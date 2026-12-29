import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { academyApi } from '../lib/api.ts';
import {
  DEFAULT_APPEARANCE_CONFIG,
  getCartoonPresets,
  getClassicPresets,
  resolveBoardTheme,
} from '../chess/appearanceThemes.ts';
import type {
  AppearanceMode,
  AppearancePlatformConfig,
  BoardPreferences,
  BoardThemeDef,
  PieceStyleId,
} from '../chess/types.ts';

interface AppearanceContextValue {
  config: AppearancePlatformConfig;
  appearanceMode: AppearanceMode;
  activeBoardTheme: BoardThemeDef;
  activePieceStyle: PieceStyleId;
  animationsEnabled: boolean;
  reducedEffects: boolean;
  cartoonPresets: BoardThemeDef[];
  classicPresets: BoardThemeDef[];
  themeModalOpen: boolean;
  openThemeModal: () => void;
  closeThemeModal: () => void;
  refreshConfig: () => Promise<void>;
  setConfig: (next: AppearancePlatformConfig) => void;
  canUseCartoon: boolean;
  getCustomPieceArt: (color: 'w' | 'b', type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k') => string | null;
}

const AppearanceContext = createContext<AppearanceContextValue>({
  config: DEFAULT_APPEARANCE_CONFIG,
  appearanceMode: 'cartoon',
  activeBoardTheme: resolveBoardTheme('candy_pop', 'cartoon', DEFAULT_APPEARANCE_CONFIG),
  activePieceStyle: 'cartoon',
  animationsEnabled: true,
  reducedEffects: false,
  cartoonPresets: getCartoonPresets(DEFAULT_APPEARANCE_CONFIG),
  classicPresets: getClassicPresets(DEFAULT_APPEARANCE_CONFIG),
  themeModalOpen: false,
  openThemeModal: () => {},
  closeThemeModal: () => {},
  refreshConfig: async () => {},
  setConfig: () => {},
  canUseCartoon: true,
  getCustomPieceArt: () => null,
});

interface AppearanceProviderProps {
  preferences: BoardPreferences;
  subscription: 'free' | 'premium';
  role: 'learner' | 'admin';
  children: React.ReactNode;
}

export const AppearanceProvider: React.FC<AppearanceProviderProps> = ({
  preferences,
  subscription,
  role,
  children,
}) => {
  const [config, setConfig] = useState<AppearancePlatformConfig>(DEFAULT_APPEARANCE_CONFIG);
  const [themeModalOpen, setThemeModalOpen] = useState(false);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await academyApi.getAppearanceConfig();
      if (res?.config) setConfig(res.config);
    } catch {
      // keep defaults cleanly
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const canUseCartoon =
    config.enableCartoonMode &&
    (config.cartoonAccess === 'free' || subscription === 'premium' || role === 'admin');

  const appearanceMode: AppearanceMode = useMemo(() => {
    const requested = preferences.appearanceMode;
    if (requested === 'cartoon' && canUseCartoon) return 'cartoon';
    if (requested === 'classic' && config.enableClassicMode) return 'classic';
    if (!config.enableClassicMode && canUseCartoon) return 'cartoon';
    if (!canUseCartoon) return 'classic';
    return config.defaultAppearanceMode === 'cartoon' && canUseCartoon ? 'cartoon' : 'classic';
  }, [preferences.appearanceMode, canUseCartoon, config.enableClassicMode, config.defaultAppearanceMode]);

  const cartoonPresets = useMemo(() => getCartoonPresets(config), [config]);
  const classicPresets = useMemo(() => getClassicPresets(config), [config]);

  const activeBoardTheme = useMemo(() => {
    if (appearanceMode === 'cartoon') {
      return resolveBoardTheme(
        preferences.cartoonPresetId || config.defaultCartoonPresetId,
        'cartoon',
        config
      );
    }
    return resolveBoardTheme(preferences.boardTheme, 'classic', config);
  }, [appearanceMode, preferences.cartoonPresetId, preferences.boardTheme, config]);

  const activePieceStyle: PieceStyleId = useMemo(() => {
    if (appearanceMode === 'cartoon') return 'cartoon';
    if (preferences.pieceStyle === 'cartoon') return 'staunton';
    return preferences.pieceStyle || 'staunton';
  }, [appearanceMode, preferences.pieceStyle]);

  const reducedEffects = Boolean(preferences.reducedEffects);
  const animationsEnabled =
    config.animationsEnabled &&
    preferences.enableAnimations !== false &&
    !reducedEffects;

  // Apply root appearance attributes so global CSS smoothly shifts between Classic & Cartoon modes
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.uiTheme = appearanceMode;
    root.dataset.cartoonPreset = appearanceMode === 'cartoon' ? activeBoardTheme.id : '';
    root.dataset.reducedEffects = reducedEffects ? 'true' : 'false';
  }, [appearanceMode, activeBoardTheme.id, reducedEffects]);

  const getCustomPieceArt = useCallback(
    (color: 'w' | 'b', type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k') => {
      if (appearanceMode !== 'cartoon') return null;
      return config.customPieceArt?.[`${color}${type}`] || null;
    },
    [appearanceMode, config.customPieceArt]
  );

  const value = useMemo<AppearanceContextValue>(
    () => ({
      config,
      appearanceMode,
      activeBoardTheme,
      activePieceStyle,
      animationsEnabled,
      reducedEffects,
      cartoonPresets,
      classicPresets,
      themeModalOpen,
      openThemeModal: () => setThemeModalOpen(true),
      closeThemeModal: () => setThemeModalOpen(false),
      refreshConfig,
      setConfig,
      canUseCartoon,
      getCustomPieceArt,
    }),
    [
      config,
      appearanceMode,
      activeBoardTheme,
      activePieceStyle,
      animationsEnabled,
      reducedEffects,
      cartoonPresets,
      classicPresets,
      themeModalOpen,
      refreshConfig,
      canUseCartoon,
      getCustomPieceArt,
    ]
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
};

export function useAppearance(): AppearanceContextValue {
  return useContext(AppearanceContext);
}
