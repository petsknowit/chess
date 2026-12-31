import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  Lightbulb,
  Microscope,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trash2,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { api } from '../../../lib/api.ts';
import { MiniChessPreview } from '../MiniChessPreview.tsx';
import type {
  EndgameAiDifficulty,
  EndgameDifficultyRank,
  EndgameStarRules,
  SovereignAnalysisConfig,
  SovereignAnalysisTierFeatures,
} from '../../../chess/types.ts';

interface AdminEndgameWorldTabProps {
  onNotify?: (msg: string) => void;
}

type LevelEditDraft = {
  id?: string;
  title: string;
  concept: string;
  difficultyRank: EndgameDifficultyRank;
  aiDifficulty: EndgameAiDifficulty;
  objectiveType: 'win' | 'defend';
  lore: string;
  learningObjective: string;
  fenStart: string;
  playerColor: 'w' | 'b';
  hintsText: string;
  explanation: string;
  xpReward: number;
  pointsReward: number;
  isPublished: boolean;
  endgameType: string;
  conceptsText: string;
  goal: string;
  mistakesText: string;
  tipsText: string;
  goodPlayNote: string;
  commonMistakeNote: string;
  nextLevelPrep: string;
};

const EMPTY_DRAFT: LevelEditDraft = {
  title: '',
  concept: '',
  difficultyRank: 'Beginner',
  aiDifficulty: 'beginner',
  objectiveType: 'win',
  lore: '',
  learningObjective: '',
  fenStart: '8/5k2/8/8/3PK3/8/8/8 w - - 0 1',
  playerColor: 'w',
  hintsText: '',
  explanation: '',
  xpReward: 100,
  pointsReward: 50,
  isPublished: true,
  endgameType: '',
  conceptsText: '',
  goal: '',
  mistakesText: '',
  tipsText: '',
  goodPlayNote: '',
  commonMistakeNote: '',
  nextLevelPrep: '',
};

export const AdminEndgameWorldTab: React.FC<AdminEndgameWorldTabProps> = ({ onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'levels' | 'settings' | 'access' | 'analytics' | 'analysis'>('levels');
  const [data, setData] = useState<Awaited<ReturnType<typeof api.adminGetEndgameWorld>> | null>(null);
  const [sovData, setSovData] = useState<Awaited<ReturnType<typeof api.adminGetSovereignAnalysis>> | null>(null);
  const [sovDraft, setSovDraft] = useState<SovereignAnalysisConfig | null>(null);
  const [savingSov, setSavingSov] = useState(false);

  // Settings form
  const [worldEnabled, setWorldEnabled] = useState(true);
  const [requiredStars, setRequiredStars] = useState(25);
  const [isPremium, setIsPremium] = useState(false);
  const [worldTitle, setWorldTitle] = useState('Endgame World');
  const [worldSubtitle, setWorldSubtitle] = useState('Mastering the Final Act');
  const [worldDescription, setWorldDescription] = useState('');
  const [starRules, setStarRules] = useState<EndgameStarRules>({
    twoStarMinAccuracy: 65,
    twoStarMaxHints: 2,
    threeStarMinAccuracy: 84,
    threeStarMaxHints: 1,
  });
  const [xpBonus, setXpBonus] = useState(35);
  const [ptsBonus, setPtsBonus] = useState(15);
  const [threeStarXp, setThreeStarXp] = useState(20);
  const [threeStarPts, setThreeStarPts] = useState(10);
  const [savingSettings, setSavingSettings] = useState(false);

  // Level editor modal
  const [editing, setEditing] = useState<LevelEditDraft | null>(null);
  const [fenStatus, setFenStatus] = useState<{
    checked: boolean;
    valid: boolean;
    message: string;
  } | null>(null);
  const [savingLevel, setSavingLevel] = useState(false);

  // Access & Progress reset controls
  const [targetUserInput, setTargetUserInput] = useState('');
  const [resetLevelId, setResetLevelId] = useState('');
  const [busyAccess, setBusyAccess] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [res, sovRes] = await Promise.all([
        api.adminGetEndgameWorld(),
        api.adminGetSovereignAnalysis().catch(() => null),
      ]);
      setData(res);
      if (sovRes) {
        setSovData(sovRes);
        setSovDraft(sovRes.config);
      }
      setWorldEnabled(res.config.endgameWorldEnabled);
      setRequiredStars(res.config.endgameWorldRequiredStars);
      setStarRules(res.config.endgameStarRules);
      setXpBonus(res.config.levelCompletionXpBonus);
      setPtsBonus(res.config.levelCompletionPointsBonus);
      setThreeStarXp(res.config.threeStarBonusXp);
      setThreeStarPts(res.config.threeStarBonusPoints);
      if (res.world) {
        setWorldTitle(res.world.title);
        setWorldSubtitle(res.world.subtitle);
        setWorldDescription(res.world.description);
        setIsPremium(res.world.isPremium);
      }
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to load Endgame World admin overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSaveSovereignAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sovDraft) return;
    try {
      setSavingSov(true);
      await api.adminUpdateSovereignAnalysis({
        ...sovDraft,
        analysisDepth: Math.min(4, Math.max(1, Number(sovDraft.analysisDepth) || 2)),
        recommendedMovesCount: Math.min(5, Math.max(1, Number(sovDraft.recommendedMovesCount) || 3)),
        freeDailyLimit: Math.max(0, Number(sovDraft.freeDailyLimit) || 0),
        premiumDailyLimit: Math.max(1, Number(sovDraft.premiumDailyLimit) || 50),
      });
      onNotify?.('Sovereign Gauntlet AI Analysis settings saved.');
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to save Sovereign Analysis settings');
    } finally {
      setSavingSov(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingSettings(true);
      await api.adminSaveEndgameWorldSettings({
        endgameWorldEnabled: worldEnabled,
        endgameWorldRequiredStars: Number(requiredStars),
        isPremium,
        worldTitle: worldTitle.trim(),
        worldSubtitle: worldSubtitle.trim(),
        worldDescription: worldDescription.trim(),
        endgameStarRules: starRules,
        levelCompletionXpBonus: Number(xpBonus),
        levelCompletionPointsBonus: Number(ptsBonus),
        threeStarBonusXp: Number(threeStarXp),
        threeStarBonusPoints: Number(threeStarPts),
      });
      onNotify?.('Endgame World settings and scoring rules saved.');
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const openEditLevel = (lvl?: NonNullable<typeof data>['levels'][number]) => {
    setFenStatus(null);
    if (!lvl) {
      setEditing({ ...EMPTY_DRAFT });
      return;
    }
    setEditing({
      id: lvl.id,
      title: lvl.title,
      concept: lvl.concept,
      difficultyRank: (lvl.difficultyRank || 'Beginner') as EndgameDifficultyRank,
      aiDifficulty: (lvl.aiDifficulty || 'beginner') as EndgameAiDifficulty,
      objectiveType: lvl.objectiveType || 'win',
      lore: lvl.lore,
      learningObjective: lvl.learningObjective,
      fenStart: lvl.fenStart,
      playerColor: lvl.playerColor,
      hintsText: (lvl.hints || []).join('\n'),
      explanation: lvl.explanation,
      xpReward: lvl.xpReward,
      pointsReward: lvl.pointsReward,
      isPublished: lvl.isPublished !== false,
      endgameType: lvl.briefing?.endgameType || '',
      conceptsText: (lvl.briefing?.concepts || []).join(', '),
      goal: lvl.briefing?.goal || '',
      mistakesText: (lvl.briefing?.commonMistakes || []).join('\n'),
      tipsText: (lvl.briefing?.tips || []).join('\n'),
      goodPlayNote: lvl.postgame?.goodPlayNote || '',
      commonMistakeNote: lvl.postgame?.watchOutNote || '',
      nextLevelPrep: lvl.postgame?.nextLevelPrep || '',
    });
  };

  const handleValidateFen = async () => {
    if (!editing) return;
    try {
      const res = await api.adminValidateEndgameFen(editing.fenStart.trim());
      setFenStatus({
        checked: true,
        valid: res.valid && !res.isGameOver,
        message: res.isGameOver
          ? 'Position is already Checkmate/Stalemate. Choose an active position.'
          : `Valid FEN (${res.pieceCount} pieces, ${res.legalMovesCount} legal moves, ${res.turn === 'w' ? 'White' : 'Black'} to move).`,
      });
    } catch (err) {
      setFenStatus({
        checked: true,
        valid: false,
        message: (err as Error).message || 'Invalid FEN position.',
      });
    }
  };

  const handleSaveLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      setSavingLevel(true);
      const splitLines = (txt: string) =>
        txt
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
      const payload = {
        title: editing.title.trim(),
        concept: editing.concept.trim(),
        difficultyRank: editing.difficultyRank,
        aiDifficulty: editing.aiDifficulty,
        objectiveType: editing.objectiveType,
        lore: editing.lore.trim(),
        learningObjective: editing.learningObjective.trim(),
        fenStart: editing.fenStart.trim(),
        playerColor: editing.playerColor,
        hints: splitLines(editing.hintsText),
        explanation: editing.explanation.trim(),
        xpReward: Number(editing.xpReward),
        pointsReward: Number(editing.pointsReward),
        isPublished: editing.isPublished,
        briefing: editing.endgameType.trim()
          ? {
              endgameType: editing.endgameType.trim(),
              concepts: editing.conceptsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              goal: editing.goal.trim() || editing.learningObjective.trim(),
              commonMistakes: splitLines(editing.mistakesText),
              tips: splitLines(editing.tipsText),
            }
          : null,
        postgame: editing.goodPlayNote.trim()
          ? {
              goodPlayNote: editing.goodPlayNote.trim(),
              watchOutNote: editing.commonMistakeNote.trim(),
              nextLevelPrep: editing.nextLevelPrep.trim(),
            }
          : null,
      };

      if (editing.id) {
        await api.adminUpdateEndgameLevel(editing.id, payload);
        onNotify?.(`Updated level "${payload.title}".`);
      } else {
        await api.adminCreateEndgameLevel(payload);
        onNotify?.(`Created new Endgame level "${payload.title}".`);
      }
      setEditing(null);
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to save level');
    } finally {
      setSavingLevel(false);
    }
  };

  const handleToggleLevelPublish = async (lvl: NonNullable<typeof data>['levels'][number]) => {
    try {
      await api.adminUpdateEndgameLevel(lvl.id, { isPublished: !(lvl.isPublished !== false) });
      onNotify?.(`${lvl.title} ${lvl.isPublished !== false ? 'disabled' : 'published'}.`);
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to toggle level publish state');
    }
  };

  const handleMoveOrder = async (idx: number, dir: -1 | 1) => {
    if (!data) return;
    const next = [...data.levels];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    try {
      await api.adminReorderEndgameLevels(next.map((l) => l.id));
      await loadData();
      onNotify?.('Updated Endgame World level order.');
    } catch (err) {
      onNotify?.((err as Error).message || 'Reorder failed');
    }
  };

  const handleDeleteLevel = async (id: string, title: string) => {
    if (!window.confirm(`Delete Endgame World level "${title}"? This removes user progress for that level.`)) {
      return;
    }
    try {
      await api.adminDeleteEndgameLevel(id);
      onNotify?.(`Deleted "${title}".`);
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Delete failed');
    }
  };

  const handleUserAccess = async (emailOrId: string, mode: 'grant' | 'revoke' | 'clear') => {
    if (!emailOrId.trim()) return;
    try {
      setBusyAccess(true);
      const res = await api.adminSetEndgameUserAccess(emailOrId.trim(), mode);
      onNotify?.(`Endgame World access override set to "${mode}" for ${res.email}.`);
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to set access override');
    } finally {
      setBusyAccess(false);
    }
  };

  const handleResetUserProgress = async (emailOrId: string, levelId?: string) => {
    if (!emailOrId.trim()) return;
    try {
      setBusyAccess(true);
      const res = await api.adminResetEndgameUserProgress(emailOrId.trim(), levelId || undefined);
      onNotify?.(`Reset Endgame World progress for ${res.email}.`);
      await loadData();
    } catch (err) {
      onNotify?.((err as Error).message || 'Failed to reset user progress');
    } finally {
      setBusyAccess(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-500">
            <Swords className="h-4 w-4" />
            <span>Endgame World Administration</span>
          </div>
          <h2 className="text-xl font-black text-slate-900 sm:text-2xl dark:text-white">
            Endgame World Campaign Manager
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure world access, star scoring rules, verified FEN positions, AI strengths, and player analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openEditLevel()}
            className="flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-cyan-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Level</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Clears</span>
          <p className="mt-1 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data.analytics.totalCompletions}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">AI Match Attempts</span>
          <p className="mt-1 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data.analytics.totalAttempts}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Unique Players</span>
          <p className="mt-1 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data.analytics.uniquePlayers}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Avg Accuracy</span>
          <p className="mt-1 text-2xl font-black text-cyan-600 tabular-nums dark:text-cyan-400">
            {data.analytics.avgAccuracy}%
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            { id: 'levels', label: `Levels (${data.levels.length})` },
            { id: 'settings', label: 'World & Star Rules' },
            { id: 'access', label: 'User Access & Reset' },
            { id: 'analytics', label: 'Completion & AI Stats' },
            { id: 'analysis', label: 'Sovereign AI Analysis' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === item.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ── TAB 1: LEVELS MANAGEMENT ── */}
      {subTab === 'levels' && (
        <div className="space-y-3">
          {data.levels.map((lvl, idx) => (
            <div
              key={lvl.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                  <MiniChessPreview fen={lvl.fenStart} className="w-16 h-16" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-black text-white dark:bg-white dark:text-slate-900">
                      #{lvl.levelNumber}
                    </span>
                    <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-600 dark:text-cyan-300">
                      {lvl.difficultyRank || 'Beginner'} · AI: {lvl.aiDifficulty || 'beginner'}
                    </span>
                    <span className="rounded bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-600 dark:text-purple-300">
                      {lvl.objectiveType === 'defend' ? 'Defend / Draw' : 'Win'}
                    </span>
                    {lvl.isPublished === false && (
                      <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-500">
                        Disabled
                      </span>
                    )}
                  </div>
                  <h4 className="mt-1 truncate text-sm font-black text-slate-900 dark:text-white">
                    {lvl.title}
                  </h4>
                  <p className="truncate font-mono text-[11px] text-slate-400">{lvl.fenStart}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleMoveOrder(idx, -1)}
                  disabled={idx === 0}
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
                  title="Move Up"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleMoveOrder(idx, 1)}
                  disabled={idx === data.levels.length - 1}
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
                  title="Move Down"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleLevelPublish(lvl)}
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  title={lvl.isPublished === false ? 'Publish Level' : 'Disable Level'}
                >
                  {lvl.isPublished === false ? <EyeOff className="h-3.5 w-3.5 text-rose-500" /> : <Eye className="h-3.5 w-3.5 text-emerald-500" />}
                </button>
                <button
                  type="button"
                  onClick={() => openEditLevel(lvl)}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteLevel(lvl.id, lvl.title)}
                  className="rounded-lg border border-rose-200 p-2 text-rose-500 hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-950/30"
                  title="Delete Level"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── TAB 2: WORLD SETTINGS & STAR SCORING ── */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="grid grid-cols-1 gap-6 rounded-3xl border border-slate-200 bg-white p-6 lg:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              World Unlock & Availability
            </h3>
            <label className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs font-bold dark:bg-slate-800">
              <span>Enable Endgame World for Players</span>
              <input
                type="checkbox"
                checked={worldEnabled}
                onChange={(e) => setWorldEnabled(e.target.checked)}
                className="h-4 w-4 accent-cyan-600"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs font-bold dark:bg-slate-800">
              <span>Require Premium Subscription</span>
              <input
                type="checkbox"
                checked={isPremium}
                onChange={(e) => setIsPremium(e.target.checked)}
                className="h-4 w-4 accent-cyan-600"
              />
            </label>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Required Adventure Stars to Unlock World
              </label>
              <input
                type="number"
                min={0}
                max={300}
                value={requiredStars}
                onChange={(e) => setRequiredStars(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                World Title & Subtitle
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  value={worldTitle}
                  onChange={(e) => setWorldTitle(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  value={worldSubtitle}
                  onChange={(e) => setWorldSubtitle(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Description
              </label>
              <textarea
                rows={3}
                value={worldDescription}
                onChange={(e) => setWorldDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Star Scoring & Completion Rewards
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  2★ Min Accuracy (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={starRules.twoStarMinAccuracy}
                  onChange={(e) =>
                    setStarRules({ ...starRules, twoStarMinAccuracy: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  2★ Max Hints
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={starRules.twoStarMaxHints}
                  onChange={(e) =>
                    setStarRules({ ...starRules, twoStarMaxHints: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  3★ Min Accuracy (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={starRules.threeStarMinAccuracy}
                  onChange={(e) =>
                    setStarRules({ ...starRules, threeStarMinAccuracy: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  3★ Max Hints
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={starRules.threeStarMaxHints}
                  onChange={(e) =>
                    setStarRules({ ...starRules, threeStarMaxHints: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-2">
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Fallback Level XP
                </label>
                <input
                  type="number"
                  min={0}
                  value={xpBonus}
                  onChange={(e) => setXpBonus(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Fallback Level Points
                </label>
                <input
                  type="number"
                  min={0}
                  value={ptsBonus}
                  onChange={(e) => setPtsBonus(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  3★ Bonus XP
                </label>
                <input
                  type="number"
                  min={0}
                  value={threeStarXp}
                  onChange={(e) => setThreeStarXp(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  3★ Bonus Points
                </label>
                <input
                  type="number"
                  min={0}
                  value={threeStarPts}
                  onChange={(e) => setThreeStarPts(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-black text-white shadow hover:bg-slate-800 dark:bg-white dark:text-slate-900"
            >
              <Save className="h-4 w-4" />
              <span>{savingSettings ? 'Saving...' : 'Save World & Scoring Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ── TAB 3: USER ACCESS & PROGRESS RESET ── */}
      {subTab === 'access' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Manual World Access Override
              </h3>
              <input
                value={targetUserInput}
                onChange={(e) => setTargetUserInput(e.target.value)}
                placeholder="Enter user email or user ID..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyAccess || !targetUserInput.trim()}
                  onClick={() => void handleUserAccess(targetUserInput, 'grant')}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <UserCheck className="h-3.5 w-3.5" /> Grant Access
                </button>
                <button
                  type="button"
                  disabled={busyAccess || !targetUserInput.trim()}
                  onClick={() => void handleUserAccess(targetUserInput, 'revoke')}
                  className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-40"
                >
                  <UserX className="h-3.5 w-3.5" /> Revoke Access
                </button>
                <button
                  type="button"
                  disabled={busyAccess || !targetUserInput.trim()}
                  onClick={() => void handleUserAccess(targetUserInput, 'clear')}
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300 disabled:opacity-40"
                >
                  Clear Override
                </button>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Reset User Endgame Progress
              </h3>
              <select
                value={resetLevelId}
                onChange={(e) => setResetLevelId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Entire Endgame World (All Levels + Title + Achievements)</option>
                {data.levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    Level {l.levelNumber}: {l.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busyAccess || !targetUserInput.trim()}
                onClick={() => void handleResetUserProgress(targetUserInput, resetLevelId)}
                className="flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Selected Progress
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-black text-slate-900 dark:text-white">
              Player Progress & Access Table
            </h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                <tr>
                  <th className="py-2 pr-3">Player</th>
                  <th className="py-2 pr-3">Cleared</th>
                  <th className="py-2 pr-3">Stars</th>
                  <th className="py-2 pr-3">Attempts</th>
                  <th className="py-2 pr-3">Accuracy</th>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.analytics.playerStats.map((p) => (
                  <tr key={p.userId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-bold text-slate-900 dark:text-white">{p.name}</p>
                      <p className="text-[11px] text-slate-400">{p.email}</p>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{p.completedCount} / {data.levels.length}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-amber-500 font-bold">{p.starsTotal} ★</td>
                    <td className="py-2.5 pr-3 tabular-nums">{p.attemptsCount}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{p.avgAccuracy}%</td>
                    <td className="py-2.5 pr-3">
                      {p.hasTitle ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                          <Crown className="h-3 w-3" /> GM
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleUserAccess(p.email, p.accessOverride === 'grant' ? 'clear' : 'grant')}
                          className="rounded-lg border border-emerald-400/50 px-2 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                        >
                          {p.accessOverride === 'grant' ? 'Granted (Clear)' : 'Grant'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUserAccess(p.email, p.accessOverride === 'revoke' ? 'clear' : 'revoke')}
                          className="rounded-lg border border-rose-400/50 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400"
                        >
                          {p.accessOverride === 'revoke' ? 'Revoked (Clear)' : 'Revoke'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResetUserProgress(p.email)}
                          className="rounded-lg border border-amber-400/50 px-2 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400"
                        >
                          Reset
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: COMPLETION, WIN RATE & AI PERFORMANCE ANALYTICS ── */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
              <BarChart3 className="h-4 w-4 text-cyan-500" /> Level Completion & Win Rates
            </h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                <tr>
                  <th className="py-2 pr-3">Level</th>
                  <th className="py-2 pr-3">AI Difficulty</th>
                  <th className="py-2 pr-3">Clears</th>
                  <th className="py-2 pr-3">Avg ★</th>
                  <th className="py-2 pr-3">Attempts (W/D/L)</th>
                  <th className="py-2 pr-3">Win Rate</th>
                  <th className="py-2">Avg Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.analytics.levelStats.map((ls) => (
                  <tr key={ls.levelId}>
                    <td className="py-2.5 pr-3 font-bold text-slate-900 dark:text-white">
                      #{ls.levelNumber} {ls.title}
                    </td>
                    <td className="py-2.5 pr-3 uppercase text-[11px] text-cyan-600 dark:text-cyan-400 font-bold">
                      {ls.aiDifficulty}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{ls.completedUsers}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-amber-500 font-bold">{ls.avgStars}</td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {ls.attempts} ({ls.wins}/{ls.draws}/{ls.losses})
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums font-bold">{ls.winRatePct}%</td>
                    <td className="py-2.5 tabular-nums">{ls.avgAccuracy}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
              <Sparkles className="h-4 w-4 text-purple-500" /> AI Difficulty Performance
            </h3>
            {data.analytics.difficultyStats.length === 0 ? (
              <p className="text-xs text-slate-500">No AI matches logged yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                  <tr>
                    <th className="py-2 pr-3">AI Tier</th>
                    <th className="py-2 pr-3">Total Matches</th>
                    <th className="py-2 pr-3">Player Wins</th>
                    <th className="py-2 pr-3">Draws</th>
                    <th className="py-2 pr-3">AI Wins</th>
                    <th className="py-2 pr-3">Player Success Rate</th>
                    <th className="py-2">Avg Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.analytics.difficultyStats.map((d) => (
                    <tr key={d.aiDifficulty}>
                      <td className="py-2.5 pr-3 font-bold uppercase text-cyan-600 dark:text-cyan-400">
                        {d.aiDifficulty}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">{d.attempts}</td>
                      <td className="py-2.5 pr-3 tabular-nums text-emerald-500 font-bold">{d.wins}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{d.draws}</td>
                      <td className="py-2.5 pr-3 tabular-nums text-rose-500">{d.losses}</td>
                      <td className="py-2.5 pr-3 tabular-nums font-bold">{d.winRatePct}%</td>
                      <td className="py-2.5 tabular-nums">{d.avgAccuracy}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 5: SOVEREIGN GAUNTLET AI GAME ANALYSIS CONTROLS & MONITORING ── */}
      {subTab === 'analysis' && sovDraft && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSovereignAnalysis}
            className="rounded-3xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                  <Microscope className="h-4 w-4 text-cyan-500" />
                  Sovereign Gauntlet AI Analysis Controls
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure engine depth, candidate move count, daily usage caps, and Free vs Pro sub-features. Administrators always retain unlimited full access.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={sovDraft.enabled}
                  onChange={(e) => setSovDraft({ ...sovDraft, enabled: e.target.checked })}
                  className="h-4 w-4 accent-cyan-500"
                />
                Enable Analyze Game Button
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300">
                  Engine Analysis Depth (1–4)
                </label>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={sovDraft.analysisDepth}
                  onChange={(e) => setSovDraft({ ...sovDraft, analysisDepth: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300">
                  Engine Strength Preset
                </label>
                <select
                  value={sovDraft.engineStrength}
                  onChange={(e) =>
                    setSovDraft({ ...sovDraft, engineStrength: e.target.value as EndgameAiDifficulty })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  {(['beginner', 'intermediate', 'expert', 'master', 'grandmaster'] as const).map((tier) => (
                    <option key={tier} value={tier}>
                      {tier.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300">
                  Recommended Candidate Moves (1–5)
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={sovDraft.recommendedMovesCount}
                  onChange={(e) =>
                    setSovDraft({ ...sovDraft, recommendedMovesCount: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300">
                  Free Daily Limit (0 = Pro only)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={sovDraft.freeDailyLimit}
                  onChange={(e) => setSovDraft({ ...sovDraft, freeDailyLimit: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300">
                  Pro Daily Limit (when capped)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  disabled={sovDraft.unlimitedForPro}
                  value={sovDraft.premiumDailyLimit}
                  onChange={(e) => setSovDraft({ ...sovDraft, premiumDailyLimit: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={sovDraft.unlimitedForPro}
                    onChange={(e) => setSovDraft({ ...sovDraft, unlimitedForPro: e.target.checked })}
                    className="h-4 w-4 accent-cyan-500"
                  />
                  Unlimited Daily Analysis for Pro
                </label>
              </div>
            </div>

            {/* Free vs Pro Feature Toggles */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              {(
                [
                  { key: 'freeFeatures', title: 'Free Learner Features' },
                  { key: 'premiumFeatures', title: 'Pro Subscriber Features' },
                ] as const
              ).map((group) => (
                <div
                  key={group.key}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <p className="font-black text-slate-900 dark:text-white">{group.title}</p>
                  {(
                    [
                      ['moveByMove', 'Move-by-Move 8-Tier Classification'],
                      ['positionInsights', 'Current Position Insights'],
                      ['recommendedMoves', 'Recommended Moves & Preview'],
                      ['keyMoments', 'Mistake & Opportunity Key Moments'],
                      ['teachMe', 'Teach Me Coaching Mode'],
                    ] as Array<[keyof SovereignAnalysisTierFeatures, string]>
                  ).map(([featKey, featLabel]) => (
                    <label
                      key={featKey}
                      className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                    >
                      <span>{featLabel}</span>
                      <input
                        type="checkbox"
                        checked={sovDraft[group.key][featKey]}
                        onChange={(e) =>
                          setSovDraft({
                            ...sovDraft,
                            [group.key]: {
                              ...sovDraft[group.key],
                              [featKey]: e.target.checked,
                            },
                          })
                        }
                        className="h-4 w-4 accent-cyan-500"
                      />
                    </label>
                  ))}
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={savingSov}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-600 px-5 py-2.5 text-xs font-black text-white shadow hover:bg-cyan-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingSov ? 'Saving...' : 'Save Analysis Controls'}</span>
            </button>
          </form>

          {/* Usage & Performance Metrics */}
          {sovData && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Total Runs</p>
                  <p className="mt-1 text-lg font-black tabular-nums">{sovData.metrics.totalAnalyses}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Today</p>
                  <p className="mt-1 text-lg font-black tabular-nums text-cyan-500">{sovData.metrics.analysesToday}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Unique Users</p>
                  <p className="mt-1 text-lg font-black tabular-nums">{sovData.metrics.uniquePlayers}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Avg Latency</p>
                  <p className="mt-1 text-lg font-black tabular-nums">{sovData.metrics.avgDurationMs} ms</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Avg Plies</p>
                  <p className="mt-1 text-lg font-black tabular-nums">{sovData.metrics.avgMovesAnalyzed}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Free / Pro / Adm</p>
                  <p className="mt-1 text-sm font-black tabular-nums">
                    {sovData.metrics.freeCount} / {sovData.metrics.proCount} / {sovData.metrics.adminCount}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h4 className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  <Lightbulb className="h-4 w-4 text-amber-500" /> Recent Analysis Sessions
                </h4>
                {sovData.recentLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No Sovereign Gauntlet analyses recorded yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                      <tr>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 pr-3">Trial</th>
                        <th className="py-2 pr-3">Tier</th>
                        <th className="py-2 pr-3">Plies</th>
                        <th className="py-2 pr-3">Depth</th>
                        <th className="py-2 pr-3">Latency</th>
                        <th className="py-2">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sovData.recentLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 pr-3">
                            <span className="font-bold">{log.userName}</span>
                            {log.userEmail && (
                              <span className="block text-[10px] text-slate-400">{log.userEmail}</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px]">{log.levelId}</td>
                          <td className="py-2 pr-3 uppercase font-bold text-cyan-500">{log.tier}</td>
                          <td className="py-2 pr-3 tabular-nums">{log.movesAnalyzed}</td>
                          <td className="py-2 pr-3 tabular-nums">D{log.depthUsed}</td>
                          <td className="py-2 pr-3 tabular-nums">{log.durationMs} ms</td>
                          <td className="py-2 text-slate-400">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── LEVEL EDITOR MODAL ── */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm">
          <form
            onSubmit={handleSaveLevel}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-black">
                {editing.id ? `Edit Level: ${editing.title}` : 'Create Endgame World Level'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xs font-bold text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-bold text-slate-300">Level Title</label>
                <input
                  required
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Core Concept</label>
                <input
                  required
                  value={editing.concept}
                  onChange={(e) => setEditing({ ...editing, concept: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Difficulty Rank Section</label>
                <select
                  value={editing.difficultyRank}
                  onChange={(e) =>
                    setEditing({ ...editing, difficultyRank: e.target.value as EndgameDifficultyRank })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                >
                  {(['Beginner', 'Intermediate', 'Expert', 'Master', 'Grandmaster'] as const).map(
                    (r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-300">AI Difficulty Tier</label>
                <select
                  value={editing.aiDifficulty}
                  onChange={(e) =>
                    setEditing({ ...editing, aiDifficulty: e.target.value as EndgameAiDifficulty })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                >
                  {(['beginner', 'intermediate', 'expert', 'master', 'grandmaster'] as const).map(
                    (d) => (
                      <option key={d} value={d}>
                        {d.toUpperCase()}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-300">Objective Type</label>
                <select
                  value={editing.objectiveType}
                  onChange={(e) =>
                    setEditing({ ...editing, objectiveType: e.target.value as 'win' | 'defend' })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                >
                  <option value="win">Win the Endgame (Checkmate / Convert)</option>
                  <option value="defend">Defend & Hold Draw (Fortress / Perpetual / Repetition)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-300">XP Reward</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.xpReward}
                    onChange={(e) => setEditing({ ...editing, xpReward: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-300">Points Reward</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.pointsReward}
                    onChange={(e) => setEditing({ ...editing, pointsReward: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>
            </div>

            {/* FEN Input + Live Preview + Validation */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-cyan-300">Starting Position (FEN)</label>
                <button
                  type="button"
                  onClick={() => void handleValidateFen()}
                  className="rounded-lg bg-cyan-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-cyan-500"
                >
                  Validate FEN Legality
                </button>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="w-24 shrink-0 overflow-hidden rounded-xl border border-slate-700">
                  <MiniChessPreview fen={editing.fenStart} className="w-24 h-24" />
                </div>
                <div className="flex-1 space-y-2">
                  <input
                    required
                    value={editing.fenStart}
                    onChange={(e) => {
                      setFenStatus(null);
                      setEditing({ ...editing, fenStart: e.target.value });
                    }}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs"
                  />
                  {fenStatus && (
                    <p
                      className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                        fenStatus.valid ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fenStatus.valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                      <span>{fenStatus.message}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <label className="font-bold text-slate-300">Objective Summary</label>
                <textarea
                  rows={2}
                  required
                  value={editing.learningObjective}
                  onChange={(e) => setEditing({ ...editing, learningObjective: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Intro Lore / Instructions</label>
                <textarea
                  rows={2}
                  required
                  value={editing.lore}
                  onChange={(e) => setEditing({ ...editing, lore: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Hints (one per line)</label>
                <textarea
                  rows={3}
                  value={editing.hintsText}
                  onChange={(e) => setEditing({ ...editing, hintsText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Post-Game Core Explanation</label>
                <textarea
                  rows={3}
                  value={editing.explanation}
                  onChange={(e) => setEditing({ ...editing, explanation: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Briefing Endgame Type</label>
                <input
                  value={editing.endgameType}
                  onChange={(e) => setEditing({ ...editing, endgameType: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Briefing Concepts (comma-separated)</label>
                <input
                  value={editing.conceptsText}
                  onChange={(e) => setEditing({ ...editing, conceptsText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Mistakes to Avoid (one per line)</label>
                <textarea
                  rows={2}
                  value={editing.mistakesText}
                  onChange={(e) => setEditing({ ...editing, mistakesText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Strategic Tips (one per line)</label>
                <textarea
                  rows={2}
                  value={editing.tipsText}
                  onChange={(e) => setEditing({ ...editing, tipsText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Post-Game Good Play Note</label>
                <textarea
                  rows={2}
                  value={editing.goodPlayNote}
                  onChange={(e) => setEditing({ ...editing, goodPlayNote: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-300">Post-Game Prep for Next Level</label>
                <textarea
                  rows={2}
                  value={editing.nextLevelPrep}
                  onChange={(e) => setEditing({ ...editing, nextLevelPrep: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingLevel}
                className="rounded-xl bg-cyan-600 px-5 py-2 text-xs font-black text-white hover:bg-cyan-500"
              >
                {savingLevel ? 'Saving...' : 'Save Level'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
