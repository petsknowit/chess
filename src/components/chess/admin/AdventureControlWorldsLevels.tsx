import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { MiniChessPreview } from '../MiniChessPreview.tsx';
import type {
  AdventureChallengeTemplate,
  AdventureCustomAchievement,
  AdventureVisualAsset,
} from '../../../chess/types.ts';

export interface AdvPerms {
  actorName: string;
  roleId: string;
  canView: boolean;
  canEdit: boolean;
  canManage: boolean;
  canAdmin: boolean;
}

export interface AdvWorldAdmin {
  id: string;
  worldNumber: number;
  title: string;
  subtitle: string;
  description: string;
  themeColor: string;
  bannerImage: string;
  icon: string;
  difficultyLevel: string;
  recommendedSkill: string;
  introTitle: string;
  introBody: string;
  introImage: string;
  completionRewardXp: number;
  completionRewardPoints: number;
  requiredStars: number;
  isPremium: boolean;
  isPublished: boolean;
  isActive: boolean;
  isSecret: boolean;
  unlockType: 'free' | 'premium' | 'points' | 'stars' | 'xp' | 'achievement' | 'manual' | 'sequential';
  pointsCost: number;
  requiredXp: number;
  requiredAchievementId: string | null;
  prereqWorldId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  levelsCount: number;
  publishedLevelsCount: number;
  visualConfig?: Record<string, unknown>;
}

interface AdvLevelAdmin {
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
  acceptableLines: string[][];
  hints: string[];
  explanation: string;
  xpReward: number;
  pointsReward: number;
  unlockItemId: string | null;
  sortOrder: number;
  playMode: 'puzzle' | 'ai_game';
  levelType: string;
  difficultyRank: string;
  difficultyTier: string;
  aiDifficulty: string;
  aiStyle: string;
  aiDepthOverride: number;
  aiThinkMs: number;
  objectiveType: 'win' | 'defend';
  timeLimitSec: number;
  moveLimit: number;
  mistakeAllowance: number;
  isPublished: boolean;
  isHidden: boolean;
  isBonus: boolean;
  completionMessage: string;
  tutorialText: string;
  starRulesOverride?: {
    enabled?: boolean;
    twoStarMinAccuracy?: number;
    twoStarMaxHints?: number;
    threeStarMinAccuracy?: number;
    threeStarMaxHints?: number;
  };
}

const INPUT_CLS =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-[#F8FAFC]';
const LABEL_CLS = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9] mb-1';

// ══════════════════════════════════════════════════════════════════════════════
// 1. WORLDS & VISUALS MANAGER
// ══════════════════════════════════════════════════════════════════════════════
export function WorldsManagerPanel({
  worlds,
  assets,
  achievements,
  perms,
  onRefresh,
  onNotify,
  onSelectWorldForLevels,
}: {
  worlds: AdvWorldAdmin[];
  assets: AdventureVisualAsset[];
  achievements: AdventureCustomAchievement[];
  perms: AdvPerms;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onSelectWorldForLevels: (worldId: string) => void;
}) {
  const [editing, setEditing] = useState<Partial<AdvWorldAdmin> | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    world: AdvWorldAdmin;
    deps?: Record<string, number>;
    warning?: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);

  const openNew = () => {
    setEditing({
      title: '',
      subtitle: '',
      description: '',
      themeColor: '#10B981',
      bannerImage: '',
      icon: 'Compass',
      difficultyLevel: 'Progressive',
      recommendedSkill: 'All Levels',
      introTitle: '',
      introBody: '',
      introImage: '',
      completionRewardXp: 150,
      completionRewardPoints: 75,
      requiredStars: 0,
      isPremium: false,
      isPublished: true,
      isActive: true,
      isSecret: false,
      unlockType: 'sequential',
      pointsCost: 0,
      requiredXp: 0,
      requiredAchievementId: null,
      prereqWorldId: null,
      startsAt: null,
      endsAt: null,
      visualConfig: { cardLayout: 'standard', borderGlow: false, bgPattern: 'none' },
    });
  };

  const handleReorder = async (nextIds: string[]) => {
    try {
      await academyApi.adminAdvReorderWorlds(nextIds);
      onNotify('World order updated');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const moveWorld = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= worlds.length) return;
    const ids = worlds.map((w) => w.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    void handleReorder(ids);
  };

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const ids = worlds.map((w) => w.id);
    const fromIdx = ids.indexOf(dragId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, dragId);
    setDragId(null);
    void handleReorder(ids);
  };

  const saveWorld = async () => {
    if (!editing || !editing.title?.trim()) {
      onNotify('World title is required', 'err');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: editing.title.trim(),
        subtitle: editing.subtitle || '',
        description: editing.description || '',
        themeColor: editing.themeColor || '#10B981',
        bannerImage: editing.bannerImage || '',
        icon: editing.icon || 'Compass',
        difficultyLevel: editing.difficultyLevel || 'Progressive',
        recommendedSkill: editing.recommendedSkill || 'All Levels',
        introTitle: editing.introTitle || '',
        introBody: editing.introBody || '',
        introImage: editing.introImage || '',
        completionRewardXp: Number(editing.completionRewardXp || 0),
        completionRewardPoints: Number(editing.completionRewardPoints || 0),
        requiredStars: Number(editing.requiredStars || 0),
        isPremium: Boolean(editing.isPremium),
        isPublished: editing.isPublished !== false,
        isActive: editing.isActive !== false,
        isSecret: Boolean(editing.isSecret),
        unlockType: editing.unlockType || 'sequential',
        pointsCost: Number(editing.pointsCost || 0),
        requiredXp: Number(editing.requiredXp || 0),
        requiredAchievementId: editing.requiredAchievementId || null,
        prereqWorldId: editing.prereqWorldId || null,
        startsAt: editing.startsAt || null,
        endsAt: editing.endsAt || null,
        visualConfig: editing.visualConfig || {},
      };
      if (editing.id) {
        await academyApi.adminAdvUpdateWorld(editing.id, payload);
        onNotify(`Updated world "${payload.title}"`);
      } else {
        await academyApi.adminAdvCreateWorld(payload);
        onNotify(`Created world "${payload.title}"`);
      }
      setEditing(null);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const duplicateWorld = async (w: AdvWorldAdmin) => {
    try {
      const res = await academyApi.adminAdvDuplicateWorld(w.id);
      onNotify(`Duplicated as "${res.title}"`);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const togglePublish = async (w: AdvWorldAdmin) => {
    try {
      await academyApi.adminAdvUpdateWorld(w.id, { isPublished: !w.isPublished });
      onNotify(`${w.title} ${!w.isPublished ? 'published' : 'unpublished'}`);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const requestDelete = async (w: AdvWorldAdmin, force = false) => {
    try {
      const res = await academyApi.adminAdvDeleteWorld(w.id, force);
      if (res.deleted || res.success) {
        onNotify(`Deleted world "${w.title}"`);
        setDeleteTarget(null);
        await onRefresh();
      }
    } catch (e) {
      const msg = (e as Error).message;
      setDeleteTarget({ world: w, warning: msg });
    }
  };

  const handleUploadAsset = async (file: File, targetField: 'bannerImage' | 'introImage') => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('Only PNG, JPEG, or WebP images allowed', 'err');
      return;
    }
    if (file.size > 1_400_000) {
      onNotify('Image must be under 1.4 MB', 'err');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.onload = () => {
          const originalDataUrl = String(reader.result);
          const img = new window.Image();
          img.onerror = () => resolve(originalDataUrl);
          img.onload = () => {
            try {
              const maxDim = targetField === 'bannerImage' ? 1400 : 1200;
              const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
              const w = Math.max(1, Math.round(img.width * scale));
              const h = Math.max(1, Math.round(img.height * scale));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) return resolve(originalDataUrl);
              ctx.drawImage(img, 0, 0, w, h);
              const webpUrl = canvas.toDataURL('image/webp', 0.84);
              resolve(webpUrl.length < originalDataUrl.length ? webpUrl : originalDataUrl);
            } catch {
              resolve(originalDataUrl);
            }
          };
          img.src = originalDataUrl;
        };
        reader.readAsDataURL(file);
      });
      const res = await academyApi.adminAdvUploadAsset({
        name: file.name.slice(0, 80),
        category: targetField === 'bannerImage' ? 'world_banner' : 'intro_art',
        dataUrl,
      });
      setEditing((prev) => (prev ? { ...prev, [targetField]: res.asset.dataUrl } : prev));
      onNotify(`Uploaded "${res.asset.name}"`);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            World Management &amp; Visual Organizer ({worlds.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Drag rows or use arrows to reorder worlds. Click a world to manage levels, unlock rules, or artwork.
          </p>
        </div>
        {perms.canEdit && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" /> Create World
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {worlds.map((w, idx) => (
          <div
            key={w.id}
            draggable={perms.canEdit}
            onDragStart={() => setDragId(w.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
            className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 transition sm:flex-row sm:items-center sm:justify-between dark:bg-[#182235] ${
              dragId === w.id
                ? 'border-emerald-500 opacity-70'
                : 'border-slate-200 dark:border-slate-700/70'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              {perms.canEdit && (
                <div className="mt-1 flex flex-col items-center gap-1 text-slate-400">
                  <GripVertical className="h-4 w-4 cursor-grab" />
                  <div className="flex flex-col">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveWorld(idx, -1)}
                      className="hover:text-emerald-500 disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === worlds.length - 1}
                      onClick={() => moveWorld(idx, 1)}
                      className="hover:text-emerald-500 disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-black text-white shadow-sm"
                style={{ backgroundColor: w.themeColor || '#10B981' }}
              >
                W{w.worldNumber}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{w.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      w.isPublished
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {w.isPublished ? 'Published' : 'Draft'}
                  </span>
                  {!w.isActive && (
                    <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-600 dark:text-rose-300">
                      Inactive
                    </span>
                  )}
                  {w.isSecret && (
                    <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-700 dark:text-purple-300">
                      Secret
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Lock className="mr-0.5 inline h-2.5 w-2.5" />
                    {w.unlockType}
                    {w.unlockType === 'points' && w.pointsCost > 0 ? ` (${w.pointsCost} pts)` : ''}
                    {w.unlockType === 'stars' || w.requiredStars > 0 ? ` · ${w.requiredStars}★` : ''}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-[#AAB7C9]">{w.subtitle || w.description}</p>
                <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{w.publishedLevelsCount}/{w.levelsCount} published levels</span>
                  <span>{w.difficultyLevel}</span>
                  <span>Reward: +{w.completionRewardXp} XP / +{w.completionRewardPoints} pts</span>
                  {(w.startsAt || w.endsAt) && (
                    <span className="text-sky-600 dark:text-sky-400">
                      Window: {w.startsAt ? w.startsAt.slice(0, 10) : 'Any'} → {w.endsAt ? w.endsAt.slice(0, 10) : 'Open'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onSelectWorldForLevels(w.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Layers className="h-3.5 w-3.5" /> Levels
              </button>
              {perms.canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditing({ ...w })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePublish(w)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title={w.isPublished ? 'Unpublish' : 'Publish'}
                  >
                    {w.isPublished ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void duplicateWorld(w)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Duplicate world"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {perms.canManage && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget({ world: w })}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                  title="Delete world"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#182235]">
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-6 w-6 shrink-0 text-rose-500" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Delete "{deleteTarget.world.title}"?
                </h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
                  This world currently has {deleteTarget.world.levelsCount} level(s). Force deleting removes the world, its levels, and dependent progress records.
                </p>
                {deleteTarget.warning && (
                  <div className="mt-2 rounded-lg bg-amber-500/10 p-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    {deleteTarget.warning}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void requestDelete(deleteTarget.world, true)}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
              >
                Confirm Force Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit World Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#182235]">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <h4 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                {editing.id ? `Edit World: ${editing.title}` : 'Create New Adventure World'}
              </h4>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLS}>World Title *</label>
                <input
                  value={editing.title || ''}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., Tactical Citadel"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Subtitle</label>
                <input
                  value={editing.subtitle || ''}
                  onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Description</label>
                <textarea
                  rows={2}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Theme Accent Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editing.themeColor || '#10B981'}
                    onChange={(e) => setEditing({ ...editing, themeColor: e.target.value })}
                    className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-transparent"
                  />
                  <input
                    value={editing.themeColor || '#10B981'}
                    onChange={(e) => setEditing({ ...editing, themeColor: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
              <div>
                <label className={LABEL_CLS}>Difficulty / Recommended Skill</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={editing.difficultyLevel || ''}
                    onChange={(e) => setEditing({ ...editing, difficultyLevel: e.target.value })}
                    placeholder="Progressive"
                    className={INPUT_CLS}
                  />
                  <input
                    value={editing.recommendedSkill || ''}
                    onChange={(e) => setEditing({ ...editing, recommendedSkill: e.target.value })}
                    placeholder="All Levels"
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLS}>Unlock Rule</label>
                <select
                  value={editing.unlockType || 'sequential'}
                  onChange={(e) =>
                    setEditing({ ...editing, unlockType: e.target.value as AdvWorldAdmin['unlockType'] })
                  }
                  className={INPUT_CLS}
                >
                  <option value="sequential">Sequential / Stars</option>
                  <option value="free">Free (Always Open)</option>
                  <option value="premium">Premium Only</option>
                  <option value="points">Purchase with Points</option>
                  <option value="xp">XP Threshold</option>
                  <option value="achievement">Achievement Required</option>
                  <option value="manual">Admin Manual Grant Only</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={LABEL_CLS}>Req Stars</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.requiredStars ?? 0}
                    onChange={(e) => setEditing({ ...editing, requiredStars: Number(e.target.value) })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Points Cost</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.pointsCost ?? 0}
                    onChange={(e) => setEditing({ ...editing, pointsCost: Number(e.target.value) })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Req XP</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.requiredXp ?? 0}
                    onChange={(e) => setEditing({ ...editing, requiredXp: Number(e.target.value) })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLS}>Prerequisite World</label>
                <select
                  value={editing.prereqWorldId || ''}
                  onChange={(e) => setEditing({ ...editing, prereqWorldId: e.target.value || null })}
                  className={INPUT_CLS}
                >
                  <option value="">None</option>
                  {worlds
                    .filter((ow) => ow.id !== editing.id)
                    .map((ow) => (
                      <option key={ow.id} value={ow.id}>
                        W{ow.worldNumber}: {ow.title}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Required Custom Achievement</label>
                <select
                  value={editing.requiredAchievementId || ''}
                  onChange={(e) => setEditing({ ...editing, requiredAchievementId: e.target.value || null })}
                  className={INPUT_CLS}
                >
                  <option value="">None</option>
                  {achievements.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LABEL_CLS}>Completion XP</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.completionRewardXp ?? 150}
                    onChange={(e) => setEditing({ ...editing, completionRewardXp: Number(e.target.value) })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Completion Points</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.completionRewardPoints ?? 75}
                    onChange={(e) => setEditing({ ...editing, completionRewardPoints: Number(e.target.value) })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LABEL_CLS}>Starts At (Optional)</label>
                  <input
                    type="datetime-local"
                    value={editing.startsAt ? editing.startsAt.slice(0, 16) : ''}
                    onChange={(e) =>
                      setEditing({ ...editing, startsAt: e.target.value ? new Date(e.target.value).toISOString() : null })
                    }
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Ends At (Optional)</label>
                  <input
                    type="datetime-local"
                    value={editing.endsAt ? editing.endsAt.slice(0, 16) : ''}
                    onChange={(e) =>
                      setEditing({ ...editing, endsAt: e.target.value ? new Date(e.target.value).toISOString() : null })
                    }
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLS}>Banner Image URL / Upload</label>
                <div className="flex gap-2">
                  <input
                    value={editing.bannerImage || ''}
                    onChange={(e) => setEditing({ ...editing, bannerImage: e.target.value })}
                    placeholder="https://... or upload PNG/JPG/WebP"
                    className={INPUT_CLS}
                  />
                  <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? '...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadAsset(f, 'bannerImage');
                      }}
                    />
                  </label>
                </div>
                {assets.length > 0 && (
                  <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
                    {assets.slice(0, 6).map((ast) => (
                      <button
                        key={ast.id}
                        type="button"
                        onClick={() => setEditing({ ...editing, bannerImage: ast.dataUrl })}
                        className="h-8 w-12 shrink-0 overflow-hidden rounded border border-slate-300 dark:border-slate-600"
                        title={ast.name}
                      >
                        <img src={ast.dataUrl} alt={ast.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className={LABEL_CLS}>Intro Screen Title</label>
                <input
                  value={editing.introTitle || ''}
                  onChange={(e) => setEditing({ ...editing, introTitle: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Welcome to this world..."
                />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Intro Screen Body</label>
                <textarea
                  rows={2}
                  value={editing.introBody || ''}
                  onChange={(e) => setEditing({ ...editing, introBody: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1 text-xs">
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.isPublished !== false}
                    onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })}
                  />
                  Published
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={editing.isActive !== false}
                    onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                  />
                  Active
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.isPremium)}
                    onChange={(e) => setEditing({ ...editing, isPremium: e.target.checked })}
                  />
                  Premium Badge
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.isSecret)}
                    onChange={(e) => setEditing({ ...editing, isSecret: e.target.checked })}
                  />
                  Secret World
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveWorld()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editing.id ? 'Save World Changes' : 'Create World'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 2. LEVELS & CHESS VALIDATOR
// ══════════════════════════════════════════════════════════════════════════════
export function LevelsManagerPanel({
  worlds,
  selectedWorldId,
  onSelectWorldId,
  perms,
  onNotify,
  onRefreshBootstrap,
}: {
  worlds: AdvWorldAdmin[];
  selectedWorldId: string;
  onSelectWorldId: (id: string) => void;
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onRefreshBootstrap: () => Promise<void>;
}) {
  const [levels, setLevels] = useState<AdvLevelAdmin[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<Partial<AdvLevelAdmin> | null>(null);
  const [solutionText, setSolutionText] = useState('');
  const [hintsText, setHintsText] = useState('');
  const [validation, setValidation] = useState<{
    valid: boolean;
    turn?: 'w' | 'b';
    pieceCount?: number;
    legalMoves?: string[];
    inCheck?: boolean;
    isGameOver?: boolean;
    moveValidationErrors: string[];
    error?: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const activeWorldId = selectedWorldId || worlds[0]?.id || '';

  const loadLevels = async (wId: string) => {
    if (!wId) return;
    setLoading(true);
    try {
      const res = await academyApi.adminAdvGetWorldLevels(wId);
      setLevels(res.levels as unknown as AdvLevelAdmin[]);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeWorldId) void loadLevels(activeWorldId);
  }, [activeWorldId]);

  const openEditor = (lvl?: AdvLevelAdmin) => {
    setValidation(null);
    if (lvl) {
      setEditing({
        ...lvl,
        starRulesOverride: lvl.starRulesOverride || {
          enabled: false,
          twoStarMinAccuracy: 60,
          twoStarMaxHints: 3,
          threeStarMinAccuracy: 82,
          threeStarMaxHints: 1,
        },
      });
      setSolutionText((lvl.solutionMoves || []).join(', '));
      setHintsText((lvl.hints || []).join('\n'));
    } else {
      setEditing({
        worldId: activeWorldId,
        title: '',
        concept: '',
        lore: '',
        learningObjective: '',
        fenStart: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        playerColor: 'w',
        solutionMoves: [],
        acceptableLines: [],
        hints: [],
        explanation: '',
        xpReward: 60,
        pointsReward: 30,
        playMode: 'puzzle',
        levelType: 'tactical',
        difficultyRank: 'Beginner',
        difficultyTier: 'Standard',
        aiDifficulty: 'intermediate',
        aiStyle: 'balanced',
        aiDepthOverride: 0,
        aiThinkMs: 450,
        objectiveType: 'win',
        timeLimitSec: 0,
        moveLimit: 0,
        mistakeAllowance: 3,
        isPublished: true,
        isHidden: false,
        isBonus: false,
        completionMessage: '',
        tutorialText: '',
        starRulesOverride: {
          enabled: false,
          twoStarMinAccuracy: 60,
          twoStarMaxHints: 3,
          threeStarMinAccuracy: 82,
          threeStarMaxHints: 1,
        },
      });
      setSolutionText('');
      setHintsText('');
    }
  };

  const parseMoves = (txt: string) =>
    txt
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const runChessCheck = async () => {
    if (!editing?.fenStart) return;
    try {
      const moves = editing.playMode === 'puzzle' ? parseMoves(solutionText) : [];
      const res = await academyApi.adminAdvValidateChess({
        fen: editing.fenStart,
        solutionMoves: moves,
      });
      setValidation(res);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const saveLevel = async () => {
    if (!editing || !editing.title?.trim() || !editing.fenStart?.trim()) {
      onNotify('Title and starting FEN are required', 'err');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: editing.title.trim(),
        concept: editing.concept || '',
        lore: editing.lore || '',
        learningObjective: editing.learningObjective || '',
        fenStart: editing.fenStart.trim(),
        playerColor: editing.playerColor === 'b' ? 'b' : 'w',
        solutionMoves: parseMoves(solutionText),
        acceptableLines: editing.acceptableLines || [],
        hints: hintsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        explanation: editing.explanation || '',
        xpReward: Number(editing.xpReward || 0),
        pointsReward: Number(editing.pointsReward || 0),
        playMode: editing.playMode || 'puzzle',
        levelType: editing.levelType || 'tactical',
        difficultyRank: editing.difficultyRank || 'Beginner',
        difficultyTier: editing.difficultyTier || 'Standard',
        aiDifficulty: editing.aiDifficulty || 'intermediate',
        aiStyle: editing.aiStyle || 'balanced',
        aiDepthOverride: Number(editing.aiDepthOverride || 0),
        aiThinkMs: Number(editing.aiThinkMs || 450),
        objectiveType: editing.objectiveType || 'win',
        timeLimitSec: Number(editing.timeLimitSec || 0),
        moveLimit: Number(editing.moveLimit || 0),
        mistakeAllowance: Number(editing.mistakeAllowance || 0),
        isPublished: editing.isPublished !== false,
        isHidden: Boolean(editing.isHidden),
        isBonus: Boolean(editing.isBonus),
        completionMessage: editing.completionMessage || '',
        tutorialText: editing.tutorialText || '',
        starRulesOverride: editing.starRulesOverride || {},
      };
      if (editing.id) {
        await academyApi.adminAdvUpdateLevel(editing.id, payload);
        onNotify(`Updated "${payload.title}"`);
      } else {
        await academyApi.adminAdvCreateLevel(activeWorldId, payload);
        onNotify(`Created "${payload.title}"`);
      }
      setEditing(null);
      await loadLevels(activeWorldId);
      await onRefreshBootstrap();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const moveLevel = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= levels.length) return;
    const ids = levels.map((l) => l.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    try {
      await academyApi.adminAdvReorderLevels(activeWorldId, ids);
      onNotify('Level order updated');
      await loadLevels(activeWorldId);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const duplicateLevel = async (lvl: AdvLevelAdmin) => {
    try {
      await academyApi.adminAdvDuplicateLevel(lvl.id);
      onNotify(`Duplicated "${lvl.title}"`);
      await loadLevels(activeWorldId);
      await onRefreshBootstrap();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const deleteLevel = async (lvl: AdvLevelAdmin) => {
    try {
      await academyApi.adminAdvDeleteLevel(lvl.id);
      onNotify(`Deleted "${lvl.title}"`);
      await loadLevels(activeWorldId);
      await onRefreshBootstrap();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-slate-500 dark:text-[#AAB7C9]">World:</label>
          <select
            value={activeWorldId}
            onChange={(e) => onSelectWorldId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                W{w.worldNumber}: {w.title} ({w.levelsCount})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadLevels(activeWorldId)}
            className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {perms.canEdit && activeWorldId && (
          <button
            type="button"
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" /> Add Level
          </button>
        )}
      </div>

      <div className="space-y-2">
        {levels.length === 0 && !loading && (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
            No levels in this world yet. Click "Add Level" or instantiate a template.
          </div>
        )}
        {levels.map((lvl, idx) => (
          <div
            key={lvl.id}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/70 dark:bg-[#182235]"
          >
            <div className="flex items-center gap-3 min-w-0">
              {perms.canEdit && (
                <div className="flex flex-col text-slate-400">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => void moveLevel(idx, -1)}
                    className="hover:text-emerald-500 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === levels.length - 1}
                    onClick={() => void moveLevel(idx, 1)}
                    className="hover:text-emerald-500 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>
              )}
              <div className="shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                <MiniChessPreview fen={lvl.fenStart} className="h-14 w-14" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">#{lvl.levelNumber}</span>
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{lvl.title}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {lvl.playMode === 'ai_game' ? `AI (${lvl.aiDifficulty})` : 'Puzzle'}
                  </span>
                  {!lvl.isPublished && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-600 dark:text-amber-300">
                      Draft
                    </span>
                  )}
                  {lvl.isBonus && (
                    <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-600 dark:text-purple-300">
                      Bonus
                    </span>
                  )}
                  {lvl.isHidden && (
                    <span className="rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                      Hidden
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-[#AAB7C9]">
                  {lvl.concept || lvl.learningObjective}
                </p>
                <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-400">
                  <span>{lvl.difficultyRank}</span>
                  <span>+{lvl.xpReward} XP / +{lvl.pointsReward} pts</span>
                  {lvl.timeLimitSec > 0 && <span>Timer: {lvl.timeLimitSec}s</span>}
                  {lvl.moveLimit > 0 && <span>Max moves: {lvl.moveLimit}</span>}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {perms.canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditor(lvl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void duplicateLevel(lvl)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Duplicate"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {perms.canManage && (
                <button
                  type="button"
                  onClick={() => void deleteLevel(lvl)}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Level Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#182235]">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <h4 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                {editing.id ? `Edit Level: ${editing.title}` : 'Create Level'}
              </h4>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-[200px_1fr]">
              <div className="space-y-3">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-[#0F172A]">
                  <MiniChessPreview fen={editing.fenStart || '8/8/8/8/8/8/8/8 w - - 0 1'} className="mx-auto h-40 w-40" />
                </div>
                <button
                  type="button"
                  onClick={() => void runChessCheck()}
                  className="w-full rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white hover:bg-sky-500"
                >
                  Validate FEN &amp; Lines
                </button>
                {validation && (
                  <div
                    className={`rounded-xl border p-2.5 text-[11px] ${
                      validation.valid
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-bold">
                      {validation.valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                      {validation.valid ? 'Position Valid' : 'Invalid'}
                    </div>
                    {validation.valid && (
                      <div className="mt-1 space-y-0.5 opacity-90">
                        <div>Turn: {validation.turn === 'w' ? 'White' : 'Black'}</div>
                        <div>Pieces: {validation.pieceCount}</div>
                        <div>Legal moves: {validation.legalMoves?.length ?? 0}</div>
                        {validation.inCheck && <div className="font-bold">In check!</div>}
                      </div>
                    )}
                    {validation.error && <div className="mt-1">{validation.error}</div>}
                    {validation.moveValidationErrors?.map((err, i) => (
                      <div key={i} className="mt-0.5">• {err}</div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={LABEL_CLS}>Level Title *</label>
                  <input
                    value={editing.title || ''}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Concept Tag</label>
                  <input
                    value={editing.concept || ''}
                    onChange={(e) => setEditing({ ...editing, concept: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Starting Position (FEN) *</label>
                  <input
                    value={editing.fenStart || ''}
                    onChange={(e) => setEditing({ ...editing, fenStart: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Play Mode</label>
                  <select
                    value={editing.playMode || 'puzzle'}
                    onChange={(e) => setEditing({ ...editing, playMode: e.target.value as 'puzzle' | 'ai_game' })}
                    className={INPUT_CLS}
                  >
                    <option value="puzzle">Puzzle / Guided Line</option>
                    <option value="ai_game">Live AI Match</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Player Color &amp; Objective</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editing.playerColor || 'w'}
                      onChange={(e) => setEditing({ ...editing, playerColor: e.target.value as 'w' | 'b' })}
                      className={INPUT_CLS}
                    >
                      <option value="w">White</option>
                      <option value="b">Black</option>
                    </select>
                    <select
                      value={editing.objectiveType || 'win'}
                      onChange={(e) => setEditing({ ...editing, objectiveType: e.target.value as 'win' | 'defend' })}
                      className={INPUT_CLS}
                    >
                      <option value="win">Win</option>
                      <option value="defend">Defend</option>
                    </select>
                  </div>
                </div>
                {editing.playMode === 'puzzle' ? (
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Solution Moves (SAN, comma/space separated)</label>
                    <input
                      value={solutionText}
                      onChange={(e) => setSolutionText(e.target.value)}
                      placeholder="e.g., Qh5+, g6, Qxe5"
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className={LABEL_CLS}>AI Difficulty &amp; Style</label>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={editing.aiDifficulty || 'intermediate'}
                          onChange={(e) => setEditing({ ...editing, aiDifficulty: e.target.value })}
                          className={INPUT_CLS}
                        >
                          <option value="beginner">Beginner</option>
                          <option value="intermediate">Intermediate</option>
                          <option value="expert">Expert</option>
                          <option value="master">Master</option>
                          <option value="grandmaster">Grandmaster</option>
                        </select>
                        <select
                          value={editing.aiStyle || 'balanced'}
                          onChange={(e) => setEditing({ ...editing, aiStyle: e.target.value })}
                          className={INPUT_CLS}
                        >
                          <option value="balanced">Balanced</option>
                          <option value="aggressive">Aggressive</option>
                          <option value="defensive">Defensive</option>
                          <option value="positional">Positional</option>
                          <option value="tactical">Tactical</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={LABEL_CLS}>Depth Override (0=auto)</label>
                        <input
                          type="number"
                          min={0}
                          max={6}
                          value={editing.aiDepthOverride ?? 0}
                          onChange={(e) => setEditing({ ...editing, aiDepthOverride: Number(e.target.value) })}
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Think ms</label>
                        <input
                          type="number"
                          min={50}
                          max={5000}
                          value={editing.aiThinkMs ?? 450}
                          onChange={(e) => setEditing({ ...editing, aiThinkMs: Number(e.target.value) })}
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  </>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className={LABEL_CLS}>Time Limit (s)</label>
                    <input
                      type="number"
                      min={0}
                      value={editing.timeLimitSec ?? 0}
                      onChange={(e) => setEditing({ ...editing, timeLimitSec: Number(e.target.value) })}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Move Limit</label>
                    <input
                      type="number"
                      min={0}
                      value={editing.moveLimit ?? 0}
                      onChange={(e) => setEditing({ ...editing, moveLimit: Number(e.target.value) })}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Mistakes Allowed</label>
                    <input
                      type="number"
                      min={0}
                      value={editing.mistakeAllowance ?? 3}
                      onChange={(e) => setEditing({ ...editing, mistakeAllowance: Number(e.target.value) })}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLS}>XP Reward</label>
                    <input
                      type="number"
                      min={0}
                      value={editing.xpReward ?? 60}
                      onChange={(e) => setEditing({ ...editing, xpReward: Number(e.target.value) })}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Points Reward</label>
                    <input
                      type="number"
                      min={0}
                      value={editing.pointsReward ?? 30}
                      onChange={(e) => setEditing({ ...editing, pointsReward: Number(e.target.value) })}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLS}>Learning Objective</label>
                  <input
                    value={editing.learningObjective || ''}
                    onChange={(e) => setEditing({ ...editing, learningObjective: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Difficulty Rank</label>
                  <select
                    value={editing.difficultyRank || 'Beginner'}
                    onChange={(e) => setEditing({ ...editing, difficultyRank: e.target.value })}
                    className={INPUT_CLS}
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Expert">Expert</option>
                    <option value="Master">Master</option>
                    <option value="Grandmaster">Grandmaster</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Hints (One per line)</label>
                  <textarea
                    rows={2}
                    value={hintsText}
                    onChange={(e) => setHintsText(e.target.value)}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Explanation / Post-Game Lesson</label>
                  <textarea
                    rows={2}
                    value={editing.explanation || ''}
                    onChange={(e) => setEditing({ ...editing, explanation: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Custom Completion Message</label>
                  <textarea
                    rows={2}
                    value={editing.completionMessage || ''}
                    onChange={(e) => setEditing({ ...editing, completionMessage: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>

                {/* Star Rules Override */}
                <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-[#0F172A]">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#F8FAFC]">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.starRulesOverride?.enabled)}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          starRulesOverride: {
                            ...editing.starRulesOverride,
                            enabled: e.target.checked,
                          },
                        })
                      }
                    />
                    Override Global Star Rules for this Level
                  </label>
                  {editing.starRulesOverride?.enabled && (
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div>
                        <label className={LABEL_CLS}>2★ Min Acc %</label>
                        <input
                          type="number"
                          value={editing.starRulesOverride.twoStarMinAccuracy ?? 60}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              starRulesOverride: { ...editing.starRulesOverride, twoStarMinAccuracy: Number(e.target.value) },
                            })
                          }
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>2★ Max Hints</label>
                        <input
                          type="number"
                          value={editing.starRulesOverride.twoStarMaxHints ?? 3}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              starRulesOverride: { ...editing.starRulesOverride, twoStarMaxHints: Number(e.target.value) },
                            })
                          }
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>3★ Min Acc %</label>
                        <input
                          type="number"
                          value={editing.starRulesOverride.threeStarMinAccuracy ?? 82}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              starRulesOverride: { ...editing.starRulesOverride, threeStarMinAccuracy: Number(e.target.value) },
                            })
                          }
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>3★ Max Hints</label>
                        <input
                          type="number"
                          value={editing.starRulesOverride.threeStarMaxHints ?? 1}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              starRulesOverride: { ...editing.starRulesOverride, threeStarMaxHints: Number(e.target.value) },
                            })
                          }
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2 flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={editing.isPublished !== false}
                      onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })}
                    />
                    Published
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.isBonus)}
                      onChange={(e) => setEditing({ ...editing, isBonus: e.target.checked })}
                    />
                    Bonus Stage
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.isHidden)}
                      onChange={(e) => setEditing({ ...editing, isHidden: e.target.checked })}
                    />
                    Hidden
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveLevel()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editing.id ? 'Save Level' : 'Create Level'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 3. CHALLENGE TEMPLATES
// ══════════════════════════════════════════════════════════════════════════════
export function TemplatesManagerPanel({
  templates,
  worlds,
  perms,
  onRefresh,
  onNotify,
}: {
  templates: AdventureChallengeTemplate[];
  worlds: AdvWorldAdmin[];
  perms: AdvPerms;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [targetWorldId, setTargetWorldId] = useState(worlds[0]?.id || '');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'tactical',
    difficulty: 'Beginner',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    playerColor: 'w',
    solutionMoves: 'Qxf7#',
    objective: 'Deliver checkmate in one move.',
    explanation: '',
    hints: '',
  });

  useEffect(() => {
    if (!targetWorldId && worlds[0]?.id) setTargetWorldId(worlds[0].id);
  }, [worlds, targetWorldId]);

  const handleCreate = async () => {
    try {
      await academyApi.adminAdvCreateTemplate({
        name: form.name,
        category: form.category,
        difficulty: form.difficulty,
        fen: form.fen,
        playerColor: form.playerColor,
        solutionMoves: form.solutionMoves.split(/[\s,]+/).filter(Boolean),
        objective: form.objective,
        explanation: form.explanation,
        hints: form.hints.split('\n').map((s) => s.trim()).filter(Boolean),
      });
      onNotify(`Saved template "${form.name}"`);
      setCreating(false);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const handleInstantiate = async (tpl: AdventureChallengeTemplate) => {
    if (!targetWorldId) return onNotify('Choose a target world first', 'err');
    try {
      await academyApi.adminAdvInstantiateTemplate(tpl.id, targetWorldId);
      const wName = worlds.find((w) => w.id === targetWorldId)?.title || targetWorldId;
      onNotify(`Instantiated "${tpl.name}" into ${wName}`);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await academyApi.adminAdvDeleteTemplate(id);
      onNotify('Template deleted');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Reusable Challenge Templates ({templates.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Save validated chess challenges once and instantiate them into any Adventure world.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={targetWorldId}
            onChange={(e) => setTargetWorldId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                Target: W{w.worldNumber} {w.title}
              </option>
            ))}
          </select>
          {perms.canEdit && (
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <Plus className="h-3.5 w-3.5" /> New Template
            </button>
          )}
        </div>
      </div>

      {creating && (
        <div className="grid gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLS}>Name *</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={INPUT_CLS} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL_CLS}>Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={INPUT_CLS}>
                <option value="tactical">Tactical</option>
                <option value="endgame">Endgame</option>
                <option value="checkmate">Checkmate</option>
                <option value="defensive">Defensive</option>
                <option value="puzzle">Puzzle</option>
                <option value="ai_game">AI Game</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Difficulty</label>
              <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })} className={INPUT_CLS}>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Expert">Expert</option>
                <option value="Master">Master</option>
                <option value="Grandmaster">Grandmaster</option>
              </select>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>FEN *</label>
            <input value={form.fen} onChange={(e) => setForm({ ...form, fen: e.target.value })} className={`${INPUT_CLS} font-mono`} />
          </div>
          <div>
            <label className={LABEL_CLS}>Solution Moves</label>
            <input value={form.solutionMoves} onChange={(e) => setForm({ ...form, solutionMoves: e.target.value })} className={`${INPUT_CLS} font-mono`} />
          </div>
          <div>
            <label className={LABEL_CLS}>Objective</label>
            <input value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} className={INPUT_CLS} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">
              Cancel
            </button>
            <button type="button" onClick={() => void handleCreate()} className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
              Save Template
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((tpl) => (
          <div key={tpl.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/70 dark:bg-[#182235]">
            <MiniChessPreview fen={tpl.fen} className="h-16 w-16 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="truncate text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{tpl.name}</h4>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {tpl.category}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#AAB7C9]">{tpl.objective}</p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>{tpl.difficulty} · Used {tpl.usageCount}x</span>
                <div className="flex gap-1.5">
                  {perms.canEdit && (
                    <button
                      type="button"
                      onClick={() => void handleInstantiate(tpl)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
                    >
                      <Sparkles className="h-3 w-3" /> Add to World
                    </button>
                  )}
                  {perms.canManage && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(tpl.id)}
                      className="rounded-lg border border-rose-200 p-1 text-rose-500 hover:bg-rose-50 dark:border-rose-900/50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
