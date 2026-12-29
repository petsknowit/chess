import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Shield,
  Crown,
  Coins,
  Star,
  Check,
  Lock,
  Volume2,
  VolumeX,
  Palette,
  Award,
  RefreshCw,
  ShoppingBag,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { AvatarDisplay } from './AvatarDisplay.tsx';
import type { AcademyUser } from '../../chess/types.ts';

interface CustomizationViewProps {
  user: AcademyUser | null;
  isGuest: boolean;
  onRequireAuth: (reason: string) => void;
  onOpenCheckout: () => void;
  onPointsUpdated?: (newBalance: number) => void;
  onToast?: (msg: string) => void;
}

interface CustomItem {
  id: string;
  type: 'avatar' | 'frame' | 'title' | 'theme_preset' | 'piece_style' | 'sound';
  name: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  category: string;
  iconOrImage: string;
  pointsCost: number;
  isPremium: boolean;
  unlockType: 'free' | 'points' | 'stars' | 'xp' | 'achievement' | 'adventure' | 'pro';
  unlockThreshold: number;
  isUnlocked: boolean;
  canAfford: boolean;
}

type TabKey = 'avatars' | 'frames' | 'titles' | 'themes';

const RARITY_BADGES: Record<string, { bg: string; text: string; border: string }> = {
  common: { bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-600 dark:text-slate-300', border: 'border-slate-300 dark:border-slate-700' },
  rare: { bg: 'bg-blue-50 dark:bg-blue-950/60', text: 'text-blue-600 dark:text-blue-400', border: 'border-blue-300 dark:border-blue-800' },
  epic: { bg: 'bg-purple-50 dark:bg-purple-950/60', text: 'text-purple-600 dark:text-purple-400', border: 'border-purple-300 dark:border-purple-800' },
  legendary: { bg: 'bg-amber-50 dark:bg-amber-950/60', text: 'text-amber-600 dark:text-amber-400', border: 'border-amber-300 dark:border-amber-700' },
};

const BOARD_PRESETS = [
  { id: 'candy_pop', name: 'Candy Pop', desc: 'Pastel pink, lavender & light sky blue', bgClass: 'from-pink-300 to-indigo-300' },
  { id: 'tropical', name: 'Tropical', desc: 'Mint green, turquoise & sunny yellow', bgClass: 'from-emerald-300 to-teal-400' },
  { id: 'arcade', name: 'Arcade Cyber', desc: 'Electric blue, purple & neon glow', bgClass: 'from-fuchsia-400 to-cyan-400' },
  { id: 'soft_cartoon', name: 'Soft Cartoon', desc: 'Gentle sky blue, cream & soft peach', bgClass: 'from-sky-200 to-amber-200' },
  { id: 'classic_wood', name: 'Classic Wood', desc: 'Traditional tournament wood chessboard', bgClass: 'from-amber-600 to-amber-800' },
];

export const CustomizationView: React.FC<CustomizationViewProps> = ({
  user,
  isGuest,
  onRequireAuth,
  onOpenCheckout,
  onPointsUpdated,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('avatars');
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<CustomItem[]>([]);
  const [userStats, setUserStats] = useState<{
    pointsBalance: number;
    xp: number;
    adventureStars: number;
    isPremium: boolean;
  } | null>(null);

  // Stored equipment
  const [equippedAvatar, setEquippedAvatar] = useState('avatar_pawn_scout');
  const [equippedFrame, setEquippedFrame] = useState('frame_wood');
  const [equippedTitle, setEquippedTitle] = useState('title_pawn_pioneer');
  const [equippedTheme, setEquippedTheme] = useState('candy_pop');
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Live preview selection
  const [previewAvatar, setPreviewAvatar] = useState('avatar_pawn_scout');
  const [previewFrame, setPreviewFrame] = useState('frame_wood');
  const [previewTitle, setPreviewTitle] = useState('title_pawn_pioneer');
  const [previewTheme, setPreviewTheme] = useState('candy_pop');

  const [rarityFilter, setRarityFilter] = useState<'all' | 'common' | 'rare' | 'epic' | 'legendary'>('all');
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const fetchCatalog = async () => {
    try {
      setLoading(true);
      const res = await api.getCustomizationsCatalog();
      setCatalog(res.catalog);
      setUserStats(res.userStats);
      if (res.profile) {
        setEquippedAvatar(res.profile.avatarId);
        setEquippedFrame(res.profile.frameId);
        setEquippedTitle(res.profile.titleId);
        setEquippedTheme(res.profile.boardTheme || 'candy_pop');

        setPreviewAvatar(res.profile.avatarId);
        setPreviewFrame(res.profile.frameId);
        setPreviewTitle(res.profile.titleId);
        setPreviewTheme(res.profile.boardTheme || 'candy_pop');
      }
    } catch (err) {
      console.error('Failed to load customization catalog:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchCatalog();
  }, [user]);

  const handleEquip = async (type: 'avatar' | 'frame' | 'title' | 'theme', id: string) => {
    if (isGuest) {
      onRequireAuth('Create a free account to equip and customize your chess identity!');
      return;
    }

    try {
      setActionInProgress(`equip_${id}`);
      const payload: Record<string, string> = {};
      if (type === 'avatar') {
        payload.avatarId = id;
        setEquippedAvatar(id);
        setPreviewAvatar(id);
      } else if (type === 'frame') {
        payload.frameId = id;
        setEquippedFrame(id);
        setPreviewFrame(id);
      } else if (type === 'title') {
        payload.titleId = id;
        setEquippedTitle(id);
        setPreviewTitle(id);
      } else if (type === 'theme') {
        payload.boardTheme = id;
        setEquippedTheme(id);
        setPreviewTheme(id);
      }

      await api.equipCustomization(payload);
      onToast?.('Customization equipped!');
    } catch (err: unknown) {
      console.error('Failed to equip:', err);
      onToast?.((err as Error).message || 'Failed to equip item');
    } finally {
      setActionInProgress(null);
    }
  };

  const handleBuy = async (item: CustomItem) => {
    if (isGuest) {
      onRequireAuth('Sign in to purchase items with your chess points!');
      return;
    }

    if (!userStats || userStats.pointsBalance < item.pointsCost) {
      onToast?.(`You need ${item.pointsCost} points to unlock this.`);
      return;
    }

    try {
      setActionInProgress(`buy_${item.id}`);
      const res = await api.buyCustomizationItem(item.id);
      onToast?.(`Unlocked ${res.purchasedItem.name}!`);
      if (onPointsUpdated) onPointsUpdated(res.newBalance);

      // Refresh catalog to reflect new unlock
      await fetchCatalog();

      // Automatically equip newly purchased item
      if (item.type === 'avatar') handleEquip('avatar', item.id);
      else if (item.type === 'frame') handleEquip('frame', item.id);
      else if (item.type === 'title') handleEquip('title', item.id);
    } catch (err: unknown) {
      console.error('Purchase failed:', err);
      onToast?.((err as Error).message || 'Purchase failed');
    } finally {
      setActionInProgress(null);
    }
  };

  const playPreviewSound = () => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.16);
    } catch {
      // AudioContext not allowed or muted
    }
  };

  const currentTitleObj = catalog.find((c) => c.id === previewTitle);

  const filteredItems = catalog.filter((it) => {
    if (activeTab === 'avatars' && it.type !== 'avatar') return false;
    if (activeTab === 'frames' && it.type !== 'frame') return false;
    if (activeTab === 'titles' && it.type !== 'title') return false;
    if (rarityFilter !== 'all' && it.rarity !== rarityFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-indigo-900 via-purple-900 to-slate-900 p-6 text-white shadow-xl dark:border-slate-800">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-pink-500/10 blur-3xl" />
        <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-pink-300 uppercase">
              <Sparkles className="h-4 w-4" />
              <span>Identity & Customization Vault</span>
            </div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              Express Your Chess Persona
            </h1>
            <p className="mt-1.5 max-w-xl text-xs text-purple-200 sm:text-sm">
              Unlock illustrated cartoon avatars, prestigious animated frames, grandmaster titles, and playful board styles as you advance through Gambit Academy.
            </p>
          </div>

          {/* User Currency Badges */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-950/40 px-3.5 py-2 text-amber-300 backdrop-blur">
              <Coins className="h-5 w-5 text-amber-400" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400/80">Points</p>
                <p className="text-sm font-extrabold tabular-nums">{userStats?.pointsBalance ?? 0}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-sky-400/40 bg-sky-950/40 px-3.5 py-2 text-sky-300 backdrop-blur">
              <Star className="h-5 w-5 fill-sky-400 text-sky-400" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-400/80">Adventure Stars</p>
                <p className="text-sm font-extrabold tabular-nums">{userStats?.adventureStars ?? 0}</p>
              </div>
            </div>

            {userStats?.isPremium ? (
              <div className="flex items-center gap-1.5 rounded-2xl border border-amber-400/60 bg-gradient-to-r from-amber-500 to-yellow-600 px-3.5 py-2 font-bold text-slate-950 shadow-md">
                <Crown className="h-4 w-4" />
                <span className="text-xs uppercase tracking-wider">Pro Active</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenCheckout}
                className="flex items-center gap-1.5 rounded-2xl border border-pink-400/60 bg-gradient-to-r from-pink-500 to-purple-600 px-3.5 py-2 text-xs font-bold text-white shadow-md transition hover:scale-105"
              >
                <Crown className="h-4 w-4 text-amber-300" />
                <span>Get Pro Perks</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Grid: Identity Preview (Left) + Customization Catalog (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Live Identity Preview Card */}
        <div className="lg:col-span-4">
          <div className="sticky top-20 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Live Profile Preview
            </h2>

            {/* Profile Card Mock */}
            <div className="mt-4 flex flex-col items-center rounded-2xl border border-slate-100 bg-gradient-to-b from-slate-50 to-white p-5 text-center dark:border-slate-800 dark:from-slate-900 dark:to-slate-950">
              {/* Avatar + Frame Display */}
              <AvatarDisplay
                avatarId={previewAvatar}
                frameId={previewFrame}
                size="xl"
                showBadge
                className="mb-3 transition-transform hover:scale-105"
              />

              {/* Player Name */}
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                {user?.name || 'Grandmaster Candidate'}
              </h3>

              {/* Equipped / Previewed Title */}
              <div className="mt-1 flex items-center justify-center gap-1.5">
                <Award className="h-3.5 w-3.5 text-pink-500" />
                <span className="text-xs font-bold tracking-wide text-pink-600 dark:text-pink-400">
                  {currentTitleObj?.name || 'Pawn Pioneer'}
                </span>
              </div>

              {/* Mini Stats Pill Bar */}
              <div className="mt-4 flex w-full items-center justify-around rounded-xl bg-slate-100/70 p-2.5 text-xs dark:bg-slate-800/70">
                <div>
                  <p className="text-[10px] text-slate-400">Rating</p>
                  <p className="font-bold text-slate-700 dark:text-slate-200">1250</p>
                </div>
                <div className="h-6 w-px bg-slate-300 dark:bg-slate-700" />
                <div>
                  <p className="text-[10px] text-slate-400">Level</p>
                  <p className="font-bold text-slate-700 dark:text-slate-200">
                    {Math.floor((userStats?.xp || 0) / 100) + 1}
                  </p>
                </div>
                <div className="h-6 w-px bg-slate-300 dark:bg-slate-700" />
                <div>
                  <p className="text-[10px] text-slate-400">Stars</p>
                  <p className="font-bold text-amber-500">⭐ {userStats?.adventureStars || 0}</p>
                </div>
              </div>

              {/* Board Style Mini Swatch */}
              <div className="mt-4 flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <span className="font-medium">Theme:</span>
                <span className="font-bold capitalize">{previewTheme.replace('_', ' ')}</span>
              </div>

              {/* Sound Test Button */}
              <button
                type="button"
                onClick={playPreviewSound}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Volume2 className="h-3.5 w-3.5 text-pink-500" />
                <span>Test Move Sound Effect</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Customization Catalog */}
        <div className="lg:col-span-8">
          {/* Sub-tab Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setActiveTab('avatars')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'avatars'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Avatars (18)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('frames')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'frames'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Profile Frames (10)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('titles')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'titles'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Titles (12)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('themes')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'themes'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Board & Pieces
              </button>
            </div>

            {/* Rarity Filter (for items) */}
            {activeTab !== 'themes' && (
              <div className="flex items-center gap-1 text-xs">
                {(['all', 'common', 'rare', 'epic', 'legendary'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRarityFilter(r)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold capitalize transition ${
                      rarityFilter === r
                        ? 'bg-pink-500 text-white shadow-xs'
                        : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Loading Skeleton */}
          {loading ? (
            <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 md:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-48 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
              ))}
            </div>
          ) : activeTab === 'themes' ? (
            /* Board & Piece Themes Tab */
            <div className="space-y-6 pt-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Chessboard Color Themes
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select a vibrant cartoon palette or classic tournament wood.
                </p>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {BOARD_PRESETS.map((preset) => {
                    const isEquipped = equippedTheme === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={`group relative flex cursor-pointer items-center gap-3.5 rounded-2xl border p-3.5 transition ${
                          isEquipped
                            ? 'border-pink-500 bg-pink-50/40 ring-2 ring-pink-400/40 dark:border-pink-500 dark:bg-pink-950/20'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                        }`}
                        onClick={() => {
                          setPreviewTheme(preset.id);
                          handleEquip('theme', preset.id);
                        }}
                      >
                        <div
                          className={`h-12 w-12 shrink-0 rounded-xl bg-gradient-to-br ${preset.bgClass} shadow-inner flex items-center justify-center font-black text-white/90 text-sm`}
                        >
                          ♞
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <h4 className="font-bold text-slate-900 dark:text-white">{preset.name}</h4>
                            {isEquipped && (
                              <span className="flex items-center gap-1 text-[11px] font-bold text-pink-600 dark:text-pink-400">
                                <Check className="h-3 w-3" /> Equipped
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{preset.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sound Settings */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {soundEnabled ? (
                      <Volume2 className="h-5 w-5 text-emerald-500" />
                    ) : (
                      <VolumeX className="h-5 w-5 text-slate-400" />
                    )}
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">Cartoon Move Sound Effects</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Play cheerful interactive audio tones upon move completion and captures.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled(!soundEnabled)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                      soundEnabled
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {soundEnabled ? 'Enabled' : 'Muted'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Items Grid (Avatars, Frames, Titles) */
            <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 md:grid-cols-3">
              {filteredItems.map((item) => {
                const isEquipped =
                  (item.type === 'avatar' && equippedAvatar === item.id) ||
                  (item.type === 'frame' && equippedFrame === item.id) ||
                  (item.type === 'title' && equippedTitle === item.id);

                const rarityStyle = RARITY_BADGES[item.rarity] || RARITY_BADGES.common;

                return (
                  <div
                    key={item.id}
                    className={`group relative flex flex-col justify-between rounded-2xl border p-4 transition-all hover:shadow-md ${
                      isEquipped
                        ? 'border-pink-500 bg-pink-50/20 ring-2 ring-pink-400/30 dark:border-pink-500/80 dark:bg-pink-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div>
                      {/* Top Header: Rarity & Unlock Type */}
                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 font-bold uppercase tracking-wider ${rarityStyle.bg} ${rarityStyle.text} ${rarityStyle.border}`}
                        >
                          {item.rarity}
                        </span>

                        {item.isUnlocked ? (
                          <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <Check className="h-3 w-3" /> Unlocked
                          </span>
                        ) : item.isPremium ? (
                          <span className="flex items-center gap-1 font-semibold text-amber-500">
                            <Crown className="h-3 w-3" /> Pro Exclusive
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 font-semibold text-slate-400">
                            <Lock className="h-3 w-3" /> Locked
                          </span>
                        )}
                      </div>

                      {/* Item Visual Center */}
                      <div
                        className="my-3 flex cursor-pointer justify-center"
                        onClick={() => {
                          if (item.type === 'avatar') setPreviewAvatar(item.id);
                          else if (item.type === 'frame') setPreviewFrame(item.id);
                          else if (item.type === 'title') setPreviewTitle(item.id);
                        }}
                      >
                        {item.type === 'avatar' ? (
                          <AvatarDisplay avatarId={item.id} frameId={previewFrame} size="lg" />
                        ) : item.type === 'frame' ? (
                          <div className="flex items-center justify-center p-2">
                            <AvatarDisplay avatarId={previewAvatar} frameId={item.id} size="lg" />
                          </div>
                        ) : (
                          <div className="flex h-16 w-full items-center justify-center rounded-xl bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-indigo-500/10 px-3 text-center">
                            <span className="text-sm font-extrabold text-pink-600 dark:text-pink-300">
                              {item.name}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Name & Description */}
                      <h4 className="text-center font-bold text-slate-900 dark:text-white">
                        {item.name}
                      </h4>
                      <p className="mt-1 line-clamp-2 text-center text-xs text-slate-500 dark:text-slate-400">
                        {item.description}
                      </p>
                    </div>

                    {/* Bottom Action Area */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {isEquipped ? (
                        <div className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-pink-500/10 py-2 text-xs font-bold text-pink-600 dark:text-pink-400">
                          <Check className="h-3.5 w-3.5" /> Equipped
                        </div>
                      ) : item.isUnlocked ? (
                        <button
                          type="button"
                          disabled={actionInProgress !== null}
                          onClick={() => {
                            if (item.type === 'avatar') handleEquip('avatar', item.id);
                            else if (item.type === 'frame') handleEquip('frame', item.id);
                            else if (item.type === 'title') handleEquip('title', item.id);
                          }}
                          className="flex w-full items-center justify-center gap-1 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                        >
                          <span>Equip</span>
                        </button>
                      ) : item.pointsCost > 0 && item.canAfford ? (
                        <button
                          type="button"
                          disabled={actionInProgress !== null}
                          onClick={() => handleBuy(item)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                        >
                          <Coins className="h-3.5 w-3.5" />
                          <span>Buy for {item.pointsCost} Pts</span>
                        </button>
                      ) : item.isPremium ? (
                        <button
                          type="button"
                          onClick={onOpenCheckout}
                          className="flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
                        >
                          <Crown className="h-3.5 w-3.5 text-amber-300" />
                          <span>Unlock with Pro</span>
                        </button>
                      ) : (
                        <div className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          <Lock className="h-3 w-3" />
                          <span>
                            {item.unlockType === 'stars'
                              ? `Need ${item.unlockThreshold} Stars`
                              : item.unlockType === 'xp'
                              ? `Need ${item.unlockThreshold} XP`
                              : item.unlockType === 'adventure'
                              ? `Beat World ${Math.ceil(item.unlockThreshold / 10)}`
                              : `${item.pointsCost} Points`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
