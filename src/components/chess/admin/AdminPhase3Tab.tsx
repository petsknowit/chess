import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  MapPin,
  Award,
  Crown,
  Coins,
  Star,
  Users,
  Shield,
  Check,
  X,
  Plus,
  RefreshCw,
  Search,
  Lock,
} from 'lucide-react';
import { api } from '../../../lib/api.ts';
import { AvatarDisplay } from '../AvatarDisplay.tsx';

export const AdminPhase3Tab: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    config: {
      adventureModeEnabled: boolean;
      customizationEnabled: boolean;
      freeWorldsLimit: number;
      starsPerWorldUnlock: number[];
      levelCompletionXpBonus: number;
      levelCompletionPointsBonus: number;
      threeStarBonusXp: number;
      threeStarBonusPoints: number;
    };
    stats: {
      itemsCount: number;
      totalUnlocks: number;
      totalAdventurePlays: number;
      totalStarsEarned: number;
      popularAvatars: { name: string; count: number }[];
      worldCompletions: { title: string; count: number }[];
    };
  } | null>(null);

  const [savingConfig, setSavingConfig] = useState(false);
  const [configForm, setConfigForm] = useState({
    adventureModeEnabled: true,
    customizationEnabled: true,
    freeWorldsLimit: 3,
    levelCompletionXpBonus: 35,
    levelCompletionPointsBonus: 15,
    threeStarBonusXp: 20,
    threeStarBonusPoints: 10,
  });

  // Grant / Revoke form
  const [grantEmail, setGrantEmail] = useState('');
  const [grantItemId, setGrantItemId] = useState('avatar_queen_regina');
  const [granting, setGranting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await api.adminGetPhase3Overview();
      setData(res);
      setConfigForm({
        adventureModeEnabled: res.config.adventureModeEnabled,
        customizationEnabled: res.config.customizationEnabled,
        freeWorldsLimit: res.config.freeWorldsLimit,
        levelCompletionXpBonus: res.config.levelCompletionXpBonus,
        levelCompletionPointsBonus: res.config.levelCompletionPointsBonus,
        threeStarBonusXp: res.config.threeStarBonusXp,
        threeStarBonusPoints: res.config.threeStarBonusPoints,
      });
    } catch (err) {
      console.error('Failed to load admin phase 3:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchData();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingConfig(true);
      await api.adminUpdatePhase3Config(configForm);
      setFeedback('Gamification settings saved successfully!');
      setTimeout(() => setFeedback(null), 3500);
      await fetchData();
    } catch (err: unknown) {
      setFeedback((err as Error).message || 'Failed to update config');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleGrantItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantEmail.trim()) return;

    try {
      setGranting(true);
      const res = await api.adminGrantCustomization(grantEmail.trim(), grantItemId);
      setFeedback(`Successfully granted ${grantItemId} to ${res.grantedTo}!`);
      setTimeout(() => setFeedback(null), 4000);
      setGrantEmail('');
      await fetchData();
    } catch (err: unknown) {
      setFeedback((err as Error).message || 'Failed to grant item');
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeItem = async () => {
    if (!grantEmail.trim()) {
      setFeedback('Enter a user email to revoke.');
      return;
    }

    try {
      setGranting(true);
      const res = await api.adminRevokeCustomization(grantEmail.trim(), grantItemId);
      setFeedback(`Successfully revoked ${grantItemId} from ${res.revokedFrom}!`);
      setTimeout(() => setFeedback(null), 4000);
      setGrantEmail('');
      await fetchData();
    } catch (err: unknown) {
      setFeedback((err as Error).message || 'Failed to revoke item');
    } finally {
      setGranting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-pink-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-pink-500 uppercase tracking-wider">
            <Sparkles className="h-4 w-4" />
            <span>Phase 3 Administration</span>
          </div>
          <h2 className="text-xl font-black text-slate-900 sm:text-2xl dark:text-white">
            Avatars, Customization & Adventure Control
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage unlockable rewards, grant premium avatars, and configure adventure world progression.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchData}
          className="flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-pink-300 bg-pink-50 p-4 text-xs font-semibold text-pink-900 dark:border-pink-800 dark:bg-pink-950/40 dark:text-pink-200">
          {feedback}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Catalog Items</span>
            <Award className="h-4 w-4 text-pink-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data?.stats.itemsCount ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Unlocks</span>
            <Sparkles className="h-4 w-4 text-purple-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data?.stats.totalUnlocks ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Adventure Plays</span>
            <MapPin className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data?.stats.totalAdventurePlays ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Stars Earned</span>
            <Star className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {data?.stats.totalStarsEarned ?? 0}
          </p>
        </div>
      </div>

      {/* Main Settings & Item Grant Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Global Config Form */}
        <div className="lg:col-span-6">
          <form
            onSubmit={handleSaveConfig}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Progression & Reward Rules
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure free world allowances, completion rewards, and three-star bonuses.
            </p>

            <div className="mt-4 space-y-4 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Customization System Enabled
                </span>
                <input
                  type="checkbox"
                  checked={configForm.customizationEnabled}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, customizationEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-pink-600"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Adventure Mode Enabled
                </span>
                <input
                  type="checkbox"
                  checked={configForm.adventureModeEnabled}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, adventureModeEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-pink-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Free Worlds Allowance (1 to 6)
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={configForm.freeWorldsLimit}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, freeWorldsLimit: parseInt(e.target.value) || 3 })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Worlds above this limit require Pro membership or star thresholds.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Level Completion XP
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={configForm.levelCompletionXpBonus}
                    onChange={(e) =>
                      setConfigForm({
                        ...configForm,
                        levelCompletionXpBonus: parseInt(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Level Completion Points
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={configForm.levelCompletionPointsBonus}
                    onChange={(e) =>
                      setConfigForm({
                        ...configForm,
                        levelCompletionPointsBonus: parseInt(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    3-Star Bonus XP
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={configForm.threeStarBonusXp}
                    onChange={(e) =>
                      setConfigForm({
                        ...configForm,
                        threeStarBonusXp: parseInt(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    3-Star Bonus Points
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={configForm.threeStarBonusPoints}
                    onChange={(e) =>
                      setConfigForm({
                        ...configForm,
                        threeStarBonusPoints: parseInt(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingConfig}
                className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 font-bold text-white shadow-xs transition hover:bg-slate-800 dark:bg-white dark:text-slate-900"
              >
                <span>Save Gamification Settings</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Grant & Revoke Custom Items to Individual Users */}
        <div className="space-y-6 lg:col-span-6">
          <form
            onSubmit={handleGrantItem}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Grant or Revoke Customization Items
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grant exclusive avatars, profile frames, or titles directly to any player.
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  User Email or ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. learner@example.com"
                  value={grantEmail}
                  onChange={(e) => setGrantEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Select Item to Grant / Revoke
                </label>
                <select
                  value={grantItemId}
                  onChange={(e) => setGrantItemId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <optgroup label="Avatars">
                    <option value="avatar_queen_regina">Queen Regina (Legendary Pro)</option>
                    <option value="avatar_knight_valiant">Sir Gallant Knight (Rare)</option>
                    <option value="avatar_rook_golem">Citadel Golem (Rare)</option>
                    <option value="avatar_cyber_knight">Cybernetic Steed (Legendary Pro)</option>
                    <option value="avatar_flame_dragon">Dragon Sicilian (Legendary)</option>
                    <option value="avatar_champion_phoenix">Phoenix Resurgent (Legendary)</option>
                  </optgroup>
                  <optgroup label="Profile Frames">
                    <option value="frame_gold">Golden Regal Crown (Epic)</option>
                    <option value="frame_neon">Neon Cyber Glow (Epic)</option>
                    <option value="frame_diamond">Diamond Champion (Legendary Pro)</option>
                    <option value="frame_laurel">Grandmaster Laurel (Legendary Pro)</option>
                    <option value="frame_flame">Inferno Aura (Epic)</option>
                  </optgroup>
                  <optgroup label="Titles">
                    <option value="title_grandmaster_prodigy">Grandmaster Prodigy (Legendary Pro)</option>
                    <option value="title_tactical_wizard">Tactical Wizard (Epic)</option>
                    <option value="title_adventure_conqueror">Adventure Conqueror (Legendary)</option>
                  </optgroup>
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={granting || !grantEmail.trim()}
                  className="flex-1 rounded-xl bg-pink-500 py-2.5 font-bold text-white shadow-xs transition hover:bg-pink-600 disabled:opacity-40"
                >
                  Grant Item
                </button>
                <button
                  type="button"
                  onClick={handleRevokeItem}
                  disabled={granting || !grantEmail.trim()}
                  className="rounded-xl border border-slate-300 bg-slate-100 px-4 py-2.5 font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Revoke
                </button>
              </div>
            </div>
          </form>

          {/* World Completion Rates Breakdown */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Adventure World Progression Breakdown
            </h3>
            <div className="mt-3 space-y-2 text-xs">
              {data?.stats.worldCompletions?.map((wc) => (
                <div key={wc.title} className="flex items-center justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{wc.title}</span>
                  <span className="font-bold text-slate-900 tabular-nums dark:text-white">{wc.count} completions</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
