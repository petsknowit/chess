import React from 'react';
import { Check, Lock, Palette, Sparkles, X, Zap } from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import type { AppearanceMode, BoardPreferences, BoardThemeId, PieceStyleId } from '../../chess/types.ts';

interface AppearanceSelectorProps {
  preferences: BoardPreferences;
  subscription: 'free' | 'premium';
  role?: 'learner' | 'admin';
  onUpdatePreferences: (patch: Partial<BoardPreferences>) => void;
  onUpgradeClick?: () => void;
  compact?: boolean;
}

const PREVIEW_MOVES = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];

export const AppearanceSelector: React.FC<AppearanceSelectorProps> = ({
  preferences,
  subscription,
  role = 'learner',
  onUpdatePreferences,
  onUpgradeClick,
  compact = false,
}) => {
  const {
    config,
    appearanceMode,
    cartoonPresets,
    classicPresets,
    canUseCartoon,
  } = useAppearance();

  const isAdmin = role === 'admin';
  const isPro = subscription === 'premium' || isAdmin;

  const selectMode = (mode: AppearanceMode) => {
    if (mode === 'cartoon' && !canUseCartoon) {
      onUpgradeClick?.();
      return;
    }
    if (mode === 'classic' && !config.enableClassicMode) return;
    onUpdatePreferences({
      appearanceMode: mode,
      cartoonPresetId:
        mode === 'cartoon'
          ? preferences.cartoonPresetId || config.defaultCartoonPresetId || 'candy_pop'
          : preferences.cartoonPresetId,
      pieceStyle:
        mode === 'cartoon'
          ? 'cartoon'
          : preferences.pieceStyle === 'cartoon'
            ? 'staunton'
            : preferences.pieceStyle,
    });
  };

  const selectCartoonPreset = (id: BoardThemeId, locked: boolean) => {
    if (locked) {
      onUpgradeClick?.();
      return;
    }
    onUpdatePreferences({
      appearanceMode: 'cartoon',
      cartoonPresetId: id,
      pieceStyle: 'cartoon',
    });
  };

  const selectClassicTheme = (id: BoardThemeId, locked: boolean) => {
    if (locked) {
      onUpgradeClick?.();
      return;
    }
    onUpdatePreferences({
      appearanceMode: 'classic',
      boardTheme: id,
      pieceStyle: preferences.pieceStyle === 'cartoon' ? 'staunton' : preferences.pieceStyle,
    });
  };

  return (
    <div className="space-y-5">
      {/* Main Theme Switch: CLASSIC CHESS vs CARTOON CHESS */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#E5B85C]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              Chessboard Appearance
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">
            Saves automatically
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {/* CLASSIC CHESS CARD */}
          {config.enableClassicMode && (
            <button
              type="button"
              onClick={() => selectMode('classic')}
              className={`group flex items-center gap-3.5 rounded-2xl border-2 p-3 text-left transition-all ${
                appearanceMode === 'classic'
                  ? 'border-[#E5B85C] bg-[#E5B85C]/10 shadow-md'
                  : 'border-slate-200 bg-white hover:border-[#E5B85C]/60 dark:border-slate-700/70 dark:bg-[#182235]'
              }`}
            >
              <MiniChessPreview
                moves={PREVIEW_MOVES}
                boardTheme={preferences.boardTheme || 'classic_wood'}
                pieceStyle={preferences.pieceStyle === 'cartoon' ? 'staunton' : preferences.pieceStyle}
                forceMode="classic"
                className={compact ? 'h-16 w-16' : 'h-20 w-20'}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Classic Chess
                  </span>
                  {appearanceMode === 'classic' && (
                    <Check className="h-4 w-4 shrink-0 text-[#22C55E]" />
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                  Traditional board colors and tournament-style Staunton pieces.
                </p>
              </div>
            </button>
          )}

          {/* CARTOON CHESS CARD */}
          {config.enableCartoonMode && (
            <button
              type="button"
              onClick={() => selectMode('cartoon')}
              className={`group relative flex items-center gap-3.5 overflow-hidden rounded-2xl border-2 p-3 text-left transition-all ${
                appearanceMode === 'cartoon'
                  ? 'border-pink-400 bg-gradient-to-br from-pink-50 via-violet-50 to-sky-50 shadow-md dark:from-pink-500/15 dark:via-violet-500/15 dark:to-sky-500/15'
                  : 'border-slate-200 bg-white hover:border-pink-400/70 dark:border-slate-700/70 dark:bg-[#182235]'
              } ${!canUseCartoon ? 'opacity-80' : ''}`}
            >
              <MiniChessPreview
                moves={PREVIEW_MOVES}
                boardTheme={preferences.cartoonPresetId || config.defaultCartoonPresetId || 'candy_pop'}
                pieceStyle="cartoon"
                forceMode="cartoon"
                className={compact ? 'h-16 w-16' : 'h-20 w-20'}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Cartoon Chess
                    {!canUseCartoon && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                  </span>
                  {appearanceMode === 'cartoon' && (
                    <Check className="h-4 w-4 shrink-0 text-pink-500" />
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                  Vibrant rounded boards, original cartoon pieces, and playful effects.
                </p>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* CARTOON BOARD PRESETS */}
      {appearanceMode === 'cartoon' && config.enableCartoonMode && (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-[#AAB7C9]">
              <Sparkles className="h-3.5 w-3.5 text-pink-500" />
              Cartoon Board Color Presets
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
              {cartoonPresets.length} themes
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {cartoonPresets.map((preset, idx) => {
              const active = (preferences.cartoonPresetId || config.defaultCartoonPresetId) === preset.id;
              const requiresPro =
                !isPro &&
                (Boolean(preset.premium) || (config.extraPresetsAccess === 'premium' && idx >= 4));
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectCartoonPreset(preset.id, requiresPro)}
                  className={`group rounded-2xl border-2 p-2 text-left transition-all ${
                    active
                      ? 'scale-[1.01] border-pink-400 bg-pink-50/70 shadow-sm dark:border-pink-400 dark:bg-pink-500/15'
                      : 'border-slate-200 bg-white hover:border-violet-400/70 dark:border-slate-700/70 dark:bg-[#182235]'
                  } ${requiresPro ? 'opacity-75' : ''}`}
                >
                  <div
                    className="mb-2 grid h-11 w-full grid-cols-4 overflow-hidden rounded-xl border-2"
                    style={{ borderColor: preset.border }}
                  >
                    <div style={{ backgroundColor: preset.light }} />
                    <div style={{ backgroundColor: preset.dark }} />
                    <div style={{ backgroundColor: preset.light }} />
                    <div style={{ backgroundColor: preset.dark }} />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-800 dark:text-[#F8FAFC]">
                    <span className="truncate">{preset.name}</span>
                    {requiresPro ? (
                      <Lock className="h-3 w-3 shrink-0 text-amber-500" />
                    ) : active ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-pink-500" />
                    ) : null}
                  </div>
                  {preset.description && !compact && (
                    <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-500 dark:text-[#AAB7C9]">
                      {preset.description}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* CLASSIC BOARD COLORS + PIECE STYLE */}
      {appearanceMode === 'classic' && config.enableClassicMode && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {classicPresets.map((t) => {
              const locked = Boolean(t.premium && !isPro);
              const active = preferences.boardTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectClassicTheme(t.id, locked)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    active
                      ? 'border-[#E5B85C] bg-[#E5B85C]/10'
                      : 'border-slate-200 hover:border-[#E5B85C]/60 dark:border-slate-700/60'
                  } ${locked ? 'opacity-65' : ''}`}
                >
                  <div className="mb-2 grid h-9 w-full grid-cols-4 overflow-hidden rounded-md">
                    <div style={{ backgroundColor: t.light }} />
                    <div style={{ backgroundColor: t.dark }} />
                    <div style={{ backgroundColor: t.light }} />
                    <div style={{ backgroundColor: t.dark }} />
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-[#F8FAFC]">
                    <span className="truncate">{t.name}</span>
                    {locked ? (
                      <Lock className="h-3 w-3 text-[#E5B85C]" />
                    ) : active ? (
                      <Check className="h-3 w-3 text-[#22C55E]" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          <div>
            <h4 className="mb-2 text-xs font-semibold text-slate-700 uppercase dark:text-[#AAB7C9]">
              Classic Piece Style
            </h4>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'staunton', label: 'Staunton' },
                  { id: 'neo', label: 'Neo Modern' },
                  { id: 'classic_serif', label: 'Classic Serif' },
                ] as { id: PieceStyleId; label: string }[]
              ).map((ps) => (
                <button
                  key={ps.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ pieceStyle: ps.id })}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    (preferences.pieceStyle === 'cartoon' ? 'staunton' : preferences.pieceStyle) === ps.id
                      ? 'bg-[#E5B85C] text-[#101827]'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#AAB7C9]'
                  }`}
                >
                  {ps.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* DISPLAY & ACCESSIBILITY CONTROLS */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-800 sm:col-span-2 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]">
          <span className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8] ring-1 ring-white/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#F97316] ring-1 ring-slate-900/50" />
            </span>
            Highlight Last-Moved Piece (Both Players)
          </span>
          <input
            type="checkbox"
            checked={preferences.showLastMovedPieces !== false}
            onChange={(e) => onUpdatePreferences({ showLastMovedPieces: e.target.checked })}
            className="h-4 w-4 accent-[#E5B85C]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]">
          <span className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            Smooth Move Animations
          </span>
          <input
            type="checkbox"
            checked={preferences.enableAnimations !== false}
            onChange={(e) => onUpdatePreferences({ enableAnimations: e.target.checked })}
            className="h-4 w-4 accent-[#E5B85C]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]">
          <span>Reduce Visual Effects</span>
          <input
            type="checkbox"
            checked={Boolean(preferences.reducedEffects)}
            onChange={(e) => onUpdatePreferences({ reducedEffects: e.target.checked })}
            className="h-4 w-4 accent-[#E5B85C]"
          />
        </label>
      </div>
    </div>
  );
};

interface AppearanceModalProps {
  preferences: BoardPreferences;
  subscription: 'free' | 'premium';
  role?: 'learner' | 'admin';
  onUpdatePreferences: (patch: Partial<BoardPreferences>) => void;
  onUpgradeClick?: () => void;
}

export const AppearanceThemeModal: React.FC<AppearanceModalProps> = ({
  preferences,
  subscription,
  role,
  onUpdatePreferences,
  onUpgradeClick,
}) => {
  const { themeModalOpen, closeThemeModal } = useAppearance();
  if (!themeModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4"
      onClick={closeThemeModal}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6 dark:border-slate-700 dark:bg-[#182235]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeThemeModal}
          aria-label="Close theme selector"
          className="absolute top-4 right-4 rounded-xl p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="text-lg font-extrabold text-slate-900 dark:text-[#F8FAFC]">
          Board &amp; Visual Theme
        </h2>
        <p className="mt-0.5 mb-5 text-xs text-slate-500 dark:text-[#AAB7C9]">
          Switch instantly between Classic Chess and Cartoon Chess. Your choice is saved across devices.
        </p>

        <AppearanceSelector
          preferences={preferences}
          subscription={subscription}
          role={role}
          onUpdatePreferences={onUpdatePreferences}
          onUpgradeClick={onUpgradeClick}
          compact
        />

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={closeThemeModal}
            className="rounded-xl bg-[#E5B85C] px-5 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0ca75]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
