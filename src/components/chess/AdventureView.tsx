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
  Swords,
  Target,
  Bell,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { ChessBoard } from './ChessBoard.tsx';
import { AvatarDisplay } from './AvatarDisplay.tsx';
import { EndgameWorldArena, type EndgameLevelItem } from './EndgameWorldArena.tsx';
import { EndgameWorldTutorialModal } from './EndgameWorldTutorialModal.tsx';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import type {
  AcademyUser,
  BoardPreferences,
  EndgameAiDifficulty,
  EndgameBriefing,
  EndgameDifficultyRank,
  EndgamePostGameNotes,
  EndgameStarRules,
} from '../../chess/types.ts';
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
  onUserProgressUpdated?: () => void;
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
  accessOverride?: 'grant' | 'revoke' | null;
  unlockType?: string;
  pointsCost?: number;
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
  playMode?: 'puzzle' | 'ai_game';
  difficultyRank?: EndgameDifficultyRank | '';
  aiDifficulty?: EndgameAiDifficulty | '';
  objectiveType?: 'win' | 'defend';
  isPublished?: boolean;
  briefing?: EndgameBriefing | null;
  postgame?: EndgamePostGameNotes | null;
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
  onUserProgressUpdated,
  onToast,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const [loading, setLoading] = useState(true);
  const [worlds, setWorlds] = useState<WorldData[]>([]);
  const [totalStars, setTotalStars] = useState(0);
  const [maxStars, setMaxStars] = useState(90);
  const [endgameStarRules, setEndgameStarRules] = useState<EndgameStarRules | null>(null);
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

  // Endgame World Unlock Tutorial state
  const [showEndgameTutorial, setShowEndgameTutorial] = useState(false);
  const [endgameTutorialIsUnlock, setEndgameTutorialIsUnlock] = useState(false);
  const prevEndgameUnlockedRef = React.useRef<boolean | null>(null);
  const egTutorialStorageKey = `gambit_eg_tutorial_seen_${user?.id || user?.email || 'guest'}`;
  const levelStartTimeRef = React.useRef<number>(Date.now());

  // Live Adventure Control state
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [xpMultiplier, setXpMultiplier] = useState(1);
  const [pointsMultiplier, setPointsMultiplier] = useState(1);
  const [activeEventTitles, setActiveEventTitles] = useState<string[]>([]);
  const [advNotifs, setAdvNotifs] = useState<
    Array<{ id: string; triggerEvent: string; title: string; body: string; isRead: boolean; createdAt: string }>
  >([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [unlockingWorldId, setUnlockingWorldId] = useState<string | null>(null);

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

      const isAdmin = user?.role === 'admin';
      const isPro = user?.subscription === 'premium' || isAdmin;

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
        const hasClearedWorld6 =
          Boolean(localOverlay['w6_l5_zenith_boss']?.stars) ||
          (completedByWorld['world_grandmaster_castle'] || 0) >= 1;
        const egWorldEntry = worldsList.find((w) => w.id === 'world_endgame_world');
        const hasCompletedEndgameWorld =
          (completedByWorld['world_endgame_world'] || 0) >= (egWorldEntry?.levelsCount || 10);

        let prevCompleted = true;
        worldsList = worldsList.map((w) => {
          const wStars = Math.max(w.userStars || 0, starsByWorld[w.id] || 0);
          const wCompleted = Math.max(w.userCompletedCount || 0, completedByWorld[w.id] || 0);
          const meetsStars = starsCount >= w.requiredStars;
          const meetsPro = w.isUnlocked || !w.isPremium || isPro;

          let isWorldUnlocked = w.isUnlocked;
          if (isAdmin) {
            isWorldUnlocked = true;
          } else if (w.accessOverride === 'revoke') {
            isWorldUnlocked = false;
          } else if (w.accessOverride === 'grant') {
            isWorldUnlocked = true;
          } else if (w.worldNumber === 1) {
            isWorldUnlocked = true;
          } else if (w.id === 'world_space_chess' || w.worldNumber === 7) {
            isWorldUnlocked = w.isUnlocked || hasClearedWorld6 || isPro || meetsStars || starsCount >= 20;
          } else if (w.id === 'world_sovereign_gauntlet' || w.worldNumber === 9) {
            isWorldUnlocked = w.isUnlocked || hasCompletedEndgameWorld;
          } else {
            isWorldUnlocked = w.isUnlocked || ((meetsStars || prevCompleted || isPro) && meetsPro);
          }

          prevCompleted = wCompleted >= (w.levelsCount || 5);

          return {
            ...w,
            userStars: wStars,
            userCompletedCount: wCompleted,
            isUnlocked: isWorldUnlocked,
          };
        });
      } else if (isAdmin) {
        worldsList = worldsList.map((w) => ({
          ...w,
          isUnlocked: true,
        }));
      }

      setWorlds(worldsList);
      setTotalStars(starsCount);
      setMaxStars(res.maxStars || 90);
      if (res.endgameStarRules) setEndgameStarRules(res.endgameStarRules);
      setNextLevelInfo(res.nextLevel);
      setMaintenanceMode(Boolean(res.maintenanceMode));
      setMaintenanceMessage(res.maintenanceMessage || '');
      setXpMultiplier(Number(res.xpMultiplier || 1));
      setPointsMultiplier(Number(res.pointsMultiplier || 1));
      setActiveEventTitles((res.activeEvents || []).map((ev) => ev.title).filter(Boolean));

      // Automatically display Endgame World Tutorial popup when Endgame World unlocks
      const egWorld = worldsList.find((w) => w.id === 'world_endgame_world');
      if (egWorld) {
        const currentlyUnlocked = Boolean(egWorld.isUnlocked);
        const wasUnlocked = prevEndgameUnlockedRef.current;
        prevEndgameUnlockedRef.current = currentlyUnlocked;
        const hasSeen =
          typeof window !== 'undefined' && window.localStorage.getItem(egTutorialStorageKey) === '1';

        if (
          (wasUnlocked === false && currentlyUnlocked) ||
          (currentlyUnlocked && !hasSeen && (egWorld.userCompletedCount || 0) === 0)
        ) {
          setEndgameTutorialIsUnlock(true);
          setShowEndgameTutorial(true);
        }
      }
    } catch (err) {
      console.error('Failed to load adventure overview:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    prevEndgameUnlockedRef.current = null;
    void fetchOverview();
    if (!isGuest && user) {
      api
        .getAdventureNotifications()
        .then((r) => {
          setAdvNotifs(r.notifications || []);
          setUnreadNotifs(r.unreadCount || 0);
        })
        .catch(() => {});
    }
  }, [user, isGuest]);

  const handleMarkNotifsRead = async () => {
    try {
      await api.markAdventureNotificationsRead();
      setUnreadNotifs(0);
      setAdvNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const handleUnlockWithPoints = async (w: WorldData) => {
    if (isGuest || !user) {
      onRequireAuth(`Sign in to unlock ${w.title} with points.`);
      return;
    }
    setUnlockingWorldId(w.id);
    try {
      const res = await api.unlockAdventureWorldWithPoints(w.id);
      onPointsUpdated?.(res.newBalance);
      onToast?.(`Unlocked ${res.worldTitle}!`);
      await fetchOverview(true);
    } catch (e) {
      onToast?.((e as Error).message || 'Unable to unlock world');
    } finally {
      setUnlockingWorldId(null);
    }
  };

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
      if (res.endgameStarRules) setEndgameStarRules(res.endgameStarRules);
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
    levelStartTimeRef.current = Date.now();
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
    const isAdmin = user?.role === 'admin';
    const isProActive = user?.subscription === 'premium' || isAdmin;
    const isZenithClear =
      activeLevel.id === 'w6_l5_zenith_boss' ||
      activeLevel.worldId === 'world_grandmaster_castle';

    let prevCompleted = true;
    const optimisticWorlds = worlds.map((w) => {
      const nextWorldStars =
        w.id === activeLevel.worldId ? w.userStars + starGain : w.userStars;
      const nextCompletedCount =
        w.id === activeLevel.worldId && isFirstClear
          ? (w.userCompletedCount || 0) + 1
          : w.userCompletedCount;
      const meetsStars = optimisticTotalStars >= w.requiredStars;
      const meetsPremium = w.isUnlocked || !w.isPremium || isProActive;

      let isWorldUnlocked = w.isUnlocked;
      if (isAdmin) {
        isWorldUnlocked = true;
      } else if (w.accessOverride === 'revoke') {
        isWorldUnlocked = false;
      } else if (w.accessOverride === 'grant') {
        isWorldUnlocked = true;
      } else if (w.worldNumber === 1) {
        isWorldUnlocked = true;
      } else if (w.id === 'world_space_chess' || w.worldNumber === 7) {
        isWorldUnlocked = w.isUnlocked || isZenithClear || isProActive || meetsStars || optimisticTotalStars >= 20;
      } else if (w.id === 'world_sovereign_gauntlet' || w.worldNumber === 9) {
        const egWorld = worlds.find((ew) => ew.id === 'world_endgame_world');
        const egCleared =
          activeLevel.worldId === 'world_endgame_world' &&
          (nextCompletedCount || 0) >= (egWorld?.levelsCount || 10);
        isWorldUnlocked = w.isUnlocked || egCleared;
      } else {
        isWorldUnlocked = w.isUnlocked || ((meetsStars || prevCompleted || isProActive) && meetsPremium);
      }

      prevCompleted = (nextCompletedCount || 0) >= (w.levelsCount || 5);

      return {
        ...w,
        userStars: nextWorldStars,
        userCompletedCount: nextCompletedCount,
        isUnlocked: isWorldUnlocked,
      };
    });

    const currWorldIdx = optimisticWorlds.findIndex((w) => w.id === activeLevel.worldId);
    const localNextWorldRaw =
      currWorldIdx >= 0 && currWorldIdx + 1 < optimisticWorlds.length
        ? optimisticWorlds[currWorldIdx + 1]
        : null;
    const isNextWorldUnlocked = Boolean(
      localNextWorldRaw && (
        localNextWorldRaw.isUnlocked ||
        isAdmin ||
        (localNextWorldRaw.id === 'world_space_chess' && (isZenithClear || isProActive || optimisticTotalStars >= 20))
      )
    );
    const localNextWorld = localNextWorldRaw
      ? {
          id: localNextWorldRaw.id,
          worldNumber: localNextWorldRaw.worldNumber,
          title: localNextWorldRaw.title,
          subtitle: localNextWorldRaw.subtitle,
          requiredStars: localNextWorldRaw.requiredStars,
          isPremium: localNextWorldRaw.isPremium,
          isUnlocked: isNextWorldUnlocked,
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
      const durationSec = Math.max(1, Math.round((Date.now() - levelStartTimeRef.current) / 1000));
      const res = await api.completeAdventureLevel(activeLevel.id, {
        stars: starsEarned,
        hintsUsed: hintsUsedCount,
        movesTaken: Math.max(1, totalMovesCount ?? moveIndex + 1),
        durationSec,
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
      {/* ── Endgame World Unlock & Masterclass Tutorial Popup ── */}
      <EndgameWorldTutorialModal
        open={showEndgameTutorial}
        isUnlockCelebration={endgameTutorialIsUnlock}
        user={user}
        starRules={endgameStarRules}
        onClose={(dontShowAgain) => {
          setShowEndgameTutorial(false);
          if (dontShowAgain !== false && typeof window !== 'undefined') {
            window.localStorage.setItem(egTutorialStorageKey, '1');
          }
        }}
        onStartEndgameWorld={
          selectedWorldId !== 'world_endgame_world' &&
          worlds.some((w) => w.id === 'world_endgame_world' && w.isUnlocked)
            ? () => {
                void handleSelectWorld('world_endgame_world', false);
              }
            : undefined
        }
      />

      {/* ── Active Endgame World / Sovereign Gauntlet AI Match Arena ── */}
      {activeLevel &&
        (activeLevel.playMode === 'ai_game' ||
          activeLevel.worldId === 'world_endgame_world' ||
          activeLevel.worldId === 'world_sovereign_gauntlet') && (
        <EndgameWorldArena
          level={activeLevel as EndgameLevelItem}
          nextLevel={(() => {
            const idx = worldLevels.findIndex((l) => l.id === activeLevel.id);
            return idx >= 0 && idx + 1 < worldLevels.length
              ? (worldLevels[idx + 1] as EndgameLevelItem)
              : null;
          })()}
          starRules={endgameStarRules}
          user={user}
          isGuest={isGuest}
          onClose={() => setActiveLevel(null)}
          onCompleted={(result) => {
            setWorldLevels((prev) =>
              prev.map((lvl) =>
                lvl.id === result.levelId
                  ? {
                      ...lvl,
                      userCompleted: true,
                      userStars: Math.max(lvl.userStars || 0, result.starsEarned),
                    }
                  : lvl
              )
            );
            if (typeof result.totalStars === 'number') setTotalStars(result.totalStars);
            if (result.pointsAwarded > 0 && onPointsUpdated) {
              onPointsUpdated(result.pointsAwarded);
            }
            if ((result.newlyUnlockedAchievements?.length || result.unlockedTitleName || result.xpAwarded) && onUserProgressUpdated) {
              onUserProgressUpdated();
            }
            if (selectedWorldId) {
              void api.getAdventureWorld(selectedWorldId).then((r) => setWorldLevels(r.levels));
            }
            void fetchOverview(true);
          }}
          onSelectNextLevel={(nextLvl) =>
            setActiveLevel({ solutionMoves: [], ...nextLvl } as LevelData)
          }
          onToast={onToast}
        />
      )}

      {/* ── Active Level Playable Modal / Overlay (Standard Puzzle Levels) ── */}
      {activeLevel &&
        activeLevel.playMode !== 'ai_game' &&
        activeLevel.worldId !== 'world_endgame_world' &&
        activeLevel.worldId !== 'world_sovereign_gauntlet' && (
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

      {/* ── Live Maintenance Notice / Active Events / Notifications ── */}
      {maintenanceMode && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="text-xs sm:text-sm">
            <span className="font-bold">
              {user?.role === 'admin' ? 'Admin Notice — Maintenance Mode Active: ' : 'Adventure Mode Maintenance: '}
            </span>
            <span>
              {maintenanceMessage || 'Adventure Mode is currently undergoing scheduled maintenance. Please check back shortly.'}
            </span>
          </div>
        </div>
      )}

      {(xpMultiplier > 1 || pointsMultiplier > 1 || activeEventTitles.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 to-amber-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-200">
            <Sparkles className="h-4 w-4 text-amber-500" />
            <span>
              {activeEventTitles.length > 0 ? activeEventTitles.join(' · ') : 'Bonus Event Active'}
            </span>
          </div>
          <div className="flex items-center gap-2 font-extrabold text-amber-700 dark:text-amber-300">
            {xpMultiplier > 1 && <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5">{xpMultiplier}x XP</span>}
            {pointsMultiplier > 1 && <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5">{pointsMultiplier}x Pts</span>}
          </div>
        </div>
      )}

      {!isGuest && advNotifs.length > 0 && (
        <div className="relative flex justify-end">
          <button
            type="button"
            onClick={() => {
              const next = !showNotifs;
              setShowNotifs(next);
              if (next && unreadNotifs > 0) void handleMarkNotifsRead();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Bell className="h-3.5 w-3.5 text-sky-500" />
            <span>Adventure Alerts</span>
            {unreadNotifs > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                {unreadNotifs}
              </span>
            )}
          </button>
          {showNotifs && (
            <div className="absolute right-0 top-9 z-40 w-80 max-w-[90vw] space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 text-xs font-bold dark:border-slate-800">
                <span>Notifications</span>
                <button type="button" onClick={() => setShowNotifs(false)} className="text-slate-400 hover:text-slate-600">Close</button>
              </div>
              <div className="max-h-60 space-y-1.5 overflow-y-auto">
                {advNotifs.slice(0, 8).map((n) => (
                  <div key={n.id} className={`rounded-xl p-2 text-xs ${n.isRead ? 'bg-slate-50 dark:bg-slate-800/50' : 'bg-sky-500/10'}`}>
                    <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-300">{n.body}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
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
              <span className="text-amber-500">
                ⭐ {currentWorldObj.userStars} / {(currentWorldObj.levelsCount || 5) * 3} Stars
              </span>
            </div>
          </div>

          {currentWorldObj.id === 'world_endgame_world' ? (
            /* ══ Dedicated Endgame World Map (5 Difficulty Ranks, 10 Sequential Levels) ══ */
            (() => {
              const totalLevels = Math.max(1, worldLevels.length);
              const completedLevels = worldLevels.filter((l) => l.userCompleted).length;
              const completionPct = Math.round((completedLevels / totalLevels) * 100);
              const currentPlayable =
                worldLevels.find((l, i) => !l.userCompleted && (i === 0 || worldLevels[i - 1]?.userCompleted)) ||
                worldLevels[worldLevels.length - 1] ||
                null;
              const currentRankLabel = currentPlayable?.difficultyRank || 'Beginner';

              const rankSections: Array<{
                rank: EndgameDifficultyRank;
                subtitle: string;
                accent: string;
                badgeClass: string;
              }> = [
                {
                  rank: 'Beginner',
                  subtitle: 'King Activity, Opposition & Basic Rook Technique',
                  accent: 'border-emerald-500/40 bg-emerald-500/5',
                  badgeClass: 'bg-emerald-500 text-white',
                },
                {
                  rank: 'Intermediate',
                  subtitle: 'Minor Piece Coordination & Converting Advantages',
                  accent: 'border-sky-500/40 bg-sky-500/5',
                  badgeClass: 'bg-sky-500 text-white',
                },
                {
                  rank: 'Expert',
                  subtitle: 'Zugzwang, Distant Opposition & Lucena Bridge',
                  accent: 'border-violet-500/40 bg-violet-500/5',
                  badgeClass: 'bg-violet-500 text-white',
                },
                {
                  rank: 'Master',
                  subtitle: 'Complex Piece Endgames & Philidor Defensive Mastery',
                  accent: 'border-amber-500/40 bg-amber-500/5',
                  badgeClass: 'bg-amber-500 text-slate-950',
                },
                {
                  rank: 'Grandmaster',
                  subtitle: 'Deep Calculation & Ultimate Endgame Examination',
                  accent: 'border-rose-500/40 bg-rose-500/5',
                  badgeClass: 'bg-rose-500 text-white',
                },
              ];

              return (
                <div className="space-y-6">
                  {/* Hero Endgame World Banner */}
                  <div
                    className={`relative overflow-hidden p-6 text-white shadow-xl ${
                      isCartoon ? 'rounded-3xl border-2 border-cyan-400/40' : 'rounded-2xl border border-slate-700'
                    }`}
                    style={{
                      background: isCartoon
                        ? 'linear-gradient(135deg, #0E7490 0%, #312E81 55%, #1E1B4B 100%)'
                        : 'linear-gradient(135deg, #0F172A 0%, #1E293B 60%, #164E63 100%)',
                    }}
                  >
                    <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                      <div className="max-w-2xl space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-cyan-400/20 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-cyan-200">
                            Endgame Training Campaign
                          </span>
                          <span className="rounded-lg bg-amber-400/20 px-2.5 py-1 text-[11px] font-black text-amber-200">
                            Current Rank: {currentRankLabel}
                          </span>
                        </div>
                        <h2 className="text-2xl font-black sm:text-3xl">{currentWorldObj.title}</h2>
                        <p className="text-xs text-slate-200 sm:text-sm">{currentWorldObj.description}</p>

                        {/* World Completion Bar */}
                        <div className="pt-2 max-w-md space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold text-cyan-100 tabular-nums">
                            <span>
                              Progress: {completedLevels} / {totalLevels} Endgames Cleared
                            </span>
                            <span>{completionPct}%</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/60">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-300"
                              style={{ width: `${completionPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-stretch gap-3 sm:flex-row lg:flex-col shrink-0">
                        {currentPlayable && (
                          <button
                            type="button"
                            onClick={() => handleStartLevel(currentPlayable)}
                            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-5 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:scale-[1.02]"
                          >
                            <Play className="h-4 w-4 fill-slate-950" />
                            <span>
                              {completedLevels === totalLevels
                                ? 'Replay Final Challenge'
                                : `Continue Adventure · Level ${currentPlayable.levelNumber}`}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEndgameTutorialIsUnlock(false);
                            setShowEndgameTutorial(true);
                          }}
                          className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-cyan-300/40 bg-slate-950/60 px-4 py-2 text-xs font-bold text-cyan-200 transition hover:bg-slate-900"
                        >
                          <BookOpen className="h-4 w-4" />
                          <span>Endgame Guide &amp; Tips</span>
                        </button>
                        <div className="flex items-center justify-center gap-4 rounded-xl border border-white/15 bg-slate-950/50 px-4 py-2 text-xs font-bold text-slate-200">
                          <span className="flex items-center gap-1 text-amber-300 tabular-nums">
                            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                            {currentWorldObj.userStars} / {totalLevels * 3} Stars
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1 text-cyan-200">
                            <Crown className="h-4 w-4" /> Title: Endgame Grandmaster
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 5 Difficulty Sections */}
                  {loadingLevels ? (
                    <div className="flex justify-center py-12">
                      <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent" />
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {rankSections.map((sec) => {
                        const secLevels = worldLevels.filter(
                          (l) => (l.difficultyRank || 'Beginner') === sec.rank
                        );
                        if (secLevels.length === 0) return null;

                        return (
                          <div
                            key={sec.rank}
                            className={`rounded-3xl border p-4 sm:p-5 ${sec.accent} dark:bg-slate-900/50`}
                          >
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`rounded-lg px-2.5 py-1 text-xs font-black uppercase tracking-wider ${sec.badgeClass}`}
                                >
                                  {sec.rank}
                                </span>
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {sec.subtitle}
                                </span>
                              </div>
                              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                {secLevels.filter((l) => l.userCompleted).length} / {secLevels.length} Cleared
                              </span>
                            </div>

                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              {secLevels.map((lvl) => {
                                const globalIdx = worldLevels.findIndex((x) => x.id === lvl.id);
                                const prevLvl = globalIdx > 0 ? worldLevels[globalIdx - 1] : null;
                                const isAdminUser = user?.role === 'admin';
                                const isUnlocked =
                                  globalIdx === 0 || Boolean(prevLvl?.userCompleted) || isAdminUser;

                                return (
                                  <div
                                    key={lvl.id}
                                    className={`flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-all ${
                                      lvl.userCompleted
                                        ? 'border-emerald-500/50 bg-white dark:border-emerald-500/40 dark:bg-slate-900'
                                        : isUnlocked
                                          ? 'border-slate-200 bg-white hover:border-cyan-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-900'
                                          : 'border-slate-200/60 bg-slate-100/60 opacity-65 dark:border-slate-800 dark:bg-slate-950/60'
                                    }`}
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-xs font-black text-white dark:bg-white dark:text-slate-900">
                                            {lvl.levelNumber}
                                          </span>
                                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                            AI: {lvl.aiDifficulty || sec.rank}
                                          </span>
                                          {lvl.objectiveType === 'defend' ? (
                                            <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                                              <Shield className="h-3 w-3" /> Defend
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-600 dark:text-purple-300">
                                              <Target className="h-3 w-3" /> Win
                                            </span>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-0.5">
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

                                      <h4 className="mt-3 text-base font-black text-slate-900 dark:text-white">
                                        {lvl.title}
                                      </h4>
                                      <p className="text-xs font-bold text-cyan-600 dark:text-cyan-400">
                                        {lvl.concept}
                                      </p>
                                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                                        {lvl.learningObjective}
                                      </p>
                                    </div>

                                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                                      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                        +{lvl.pointsReward} Pts · +{lvl.xpReward} XP
                                      </div>

                                      {isUnlocked ? (
                                        <button
                                          type="button"
                                          onClick={() => handleStartLevel(lvl)}
                                          className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-black text-white shadow transition hover:opacity-95"
                                        >
                                          <Swords className="h-3.5 w-3.5" />
                                          <span>{lvl.userCompleted ? 'Replay Match' : 'Play Match'}</span>
                                        </button>
                                      ) : (
                                        <span className="flex min-h-[44px] items-center gap-1 text-xs font-bold text-slate-400">
                                          <Lock className="h-3.5 w-3.5" />
                                          <span>Complete Level {lvl.levelNumber - 1}</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()
          ) : currentWorldObj.id === 'world_sovereign_gauntlet' ? (
            /* ══ Dedicated Final World Map: The Sovereign Gauntlet (3 Full Complete Games) ══ */
            (() => {
              const totalMatches = Math.max(1, worldLevels.length);
              const clearedMatches = worldLevels.filter((l) => l.userCompleted).length;
              const completionPct = Math.round((clearedMatches / totalMatches) * 100);
              const nextTrial =
                worldLevels.find((l, i) => !l.userCompleted && (i === 0 || worldLevels[i - 1]?.userCompleted)) ||
                worldLevels[worldLevels.length - 1] ||
                null;
              const currentRank = nextTrial?.difficultyRank || 'Beginner';

              return (
                <div className="space-y-6">
                  {/* Royal Crimson Championship Banner */}
                  <div
                    className={`relative overflow-hidden p-6 text-white shadow-xl ${
                      isCartoon ? 'rounded-3xl border-2 border-rose-400/50' : 'rounded-2xl border border-slate-700'
                    }`}
                    style={{
                      background: isCartoon
                        ? 'linear-gradient(135deg, #9F1239 0%, #4C1D95 55%, #0F172A 100%)'
                        : 'linear-gradient(135deg, #0F172A 0%, #4C0519 60%, #1E293B 100%)',
                    }}
                  >
                    <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                      <div className="max-w-2xl space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-200">
                          <span>Final World · 3 Full Classical Matches</span>
                          <span aria-hidden="true">·</span>
                          <span>Current Trial Rank: {currentRank}</span>
                        </div>
                        <h2 className="text-2xl font-black sm:text-3xl">{currentWorldObj.title}</h2>
                        <p className="text-xs text-slate-200 sm:text-sm">{currentWorldObj.description}</p>

                        <div className="pt-2 max-w-md space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold text-rose-100 tabular-nums">
                            <span>
                              Championship Progress: {clearedMatches} / {totalMatches} Trials Conquered
                            </span>
                            <span>{completionPct}%</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/60">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-300"
                              style={{ width: `${completionPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-stretch gap-3 sm:flex-row lg:flex-col shrink-0">
                        {nextTrial && (
                          <button
                            type="button"
                            onClick={() => handleStartLevel(nextTrial)}
                            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-rose-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:scale-[1.02]"
                          >
                            <Play className="h-4 w-4 fill-slate-950" />
                            <span>
                              {clearedMatches === totalMatches
                                ? 'Replay Final Championship'
                                : `Enter Trial ${nextTrial.levelNumber} · ${nextTrial.difficultyRank}`}
                            </span>
                          </button>
                        )}
                        <div className="flex items-center justify-center gap-4 rounded-xl border border-white/15 bg-slate-950/50 px-4 py-2 text-xs font-bold text-slate-200">
                          <span className="flex items-center gap-1 text-amber-300 tabular-nums">
                            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                            {currentWorldObj.userStars} / {totalMatches * 3} Stars
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1 text-rose-200">
                            <Crown className="h-4 w-4" /> Title: Sovereign of the 64
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3 Full-Game Trial Cards (Beginner -> Master -> Grandmaster) */}
                  {loadingLevels ? (
                    <div className="flex justify-center py-12">
                      <div className="h-8 w-8 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                      {worldLevels.map((lvl, idx) => {
                        const prevLvl = idx > 0 ? worldLevels[idx - 1] : null;
                        const isAdminUser = user?.role === 'admin';
                        const isUnlocked = idx === 0 || Boolean(prevLvl?.userCompleted) || isAdminUser;
                        const tierTone =
                          lvl.aiDifficulty === 'grandmaster'
                            ? 'border-rose-500/50'
                            : lvl.aiDifficulty === 'master'
                              ? 'border-amber-500/50'
                              : 'border-emerald-500/50';

                        return (
                          <div
                            key={lvl.id}
                            className={`flex flex-col justify-between rounded-2xl border p-5 transition-all ${
                              lvl.userCompleted
                                ? 'border-emerald-500/60 bg-white dark:border-emerald-500/40 dark:bg-slate-900'
                                : isUnlocked
                                  ? `${tierTone} bg-white hover:shadow-lg dark:bg-slate-900`
                                  : 'border-slate-200/60 bg-slate-100/60 opacity-65 dark:border-slate-800 dark:bg-slate-950/60'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-xs font-black text-white dark:bg-white dark:text-slate-900">
                                    {lvl.levelNumber}
                                  </span>
                                  <span>{lvl.difficultyRank || 'Championship'}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-rose-600 dark:text-rose-400">Full Game</span>
                                </div>

                                <div className="flex items-center gap-0.5">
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

                              <h4 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
                                {lvl.title}
                              </h4>
                              <p className="mt-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                                {lvl.concept}
                              </p>
                              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                {lvl.learningObjective}
                              </p>
                            </div>

                            <div className="mt-5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                              <div className="mb-3 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                <span>Move 1 to Checkmate</span>
                                <span>+{lvl.pointsReward} Pts · +{lvl.xpReward} XP</span>
                              </div>

                              {isUnlocked ? (
                                <button
                                  type="button"
                                  onClick={() => handleStartLevel(lvl)}
                                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 px-4 py-2.5 text-xs font-black text-white shadow transition hover:opacity-95"
                                >
                                  <Swords className="h-4 w-4" />
                                  <span>{lvl.userCompleted ? 'Replay Full Match' : 'Play Full Match'}</span>
                                </button>
                              ) : (
                                <div className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-400 dark:bg-slate-800">
                                  <Lock className="h-3.5 w-3.5" />
                                  <span>Defeat Trial {lvl.levelNumber - 1} First</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <>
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
                      const prevLvl = idx > 0 ? worldLevels[idx - 1] : null;
                      const isAdminUser = user?.role === 'admin';
                      const isLevelUnlocked = idx === 0 || Boolean(prevLvl?.userCompleted) || isAdminUser;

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
            </>
          )}
        </div>
      ) : (
        /* ── All Worlds Gallery ── */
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
                          {w.id === 'world_sovereign_gauntlet'
                            ? 'Clear Endgame World'
                            : w.isPremium
                              ? 'Pro World'
                              : `Need ${w.requiredStars} ⭐`}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400" />
                          <span>
                            {w.userStars} / {(w.levelsCount || 5) * 3}
                          </span>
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
                        w.unlockType === 'points' && (w.pointsCost || 0) > 0 ? (
                          <button
                            type="button"
                            disabled={unlockingWorldId === w.id}
                            onClick={() => void handleUnlockWithPoints(w)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                          >
                            <Coins className="h-3.5 w-3.5" />
                            <span>
                              {unlockingWorldId === w.id
                                ? 'Unlocking...'
                                : `Unlock for ${w.pointsCost} Points`}
                            </span>
                          </button>
                        ) : w.isPremium ? (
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
                            <span>
                              {w.id === 'world_sovereign_gauntlet'
                                ? 'Complete Endgame World to Enter'
                                : `Collect ${w.requiredStars} Stars to Enter`}
                            </span>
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
