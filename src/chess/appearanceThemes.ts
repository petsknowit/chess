import { BOARD_THEMES, type AppearancePlatformConfig, type BoardThemeDef } from './types.ts';

export const BUILTIN_CLASSIC_IDS = [
  'classic_wood',
  'modern_dark',
  'green_tournament',
  'marble',
  'royal_blue',
];

export const BUILTIN_CARTOON_IDS = [
  'candy_pop',
  'tropical',
  'arcade',
  'soft_cartoon',
  'sunset',
  'ocean',
  'lavender_dream',
  'neon_galaxy',
];

export const DEFAULT_APPEARANCE_CONFIG: AppearancePlatformConfig = {
  enableClassicMode: true,
  enableCartoonMode: true,
  defaultAppearanceMode: 'cartoon',
  defaultCartoonPresetId: 'candy_pop',
  cartoonAccess: 'free',
  extraPresetsAccess: 'free',
  animationsEnabled: true,
  effects: {
    moveSlide: true,
    capturePop: true,
    checkPulse: true,
    celebrationConfetti: true,
    legalGlow: true,
  },
  customPresets: [],
  disabledPresetIds: [],
  customPieceArt: {},
};

export function getAllBoardThemesMap(config?: AppearancePlatformConfig | null): Record<string, BoardThemeDef> {
  const merged: Record<string, BoardThemeDef> = { ...BOARD_THEMES };
  if (config?.customPresets) {
    for (const p of config.customPresets) {
      if (p && p.id) {
        merged[p.id] = { ...p, category: 'cartoon', isCustom: true };
      }
    }
  }
  return merged;
}

export function getCartoonPresets(config?: AppearancePlatformConfig | null): BoardThemeDef[] {
  const disabled = new Set(config?.disabledPresetIds || []);
  const builtins = BUILTIN_CARTOON_IDS
    .filter((id) => !disabled.has(id))
    .map((id) => BOARD_THEMES[id])
    .filter(Boolean);
  const customs = (config?.customPresets || [])
    .filter((p) => p && p.id && !disabled.has(p.id))
    .map((p) => ({ ...p, category: 'cartoon' as const, isCustom: true }));
  return [...builtins, ...customs];
}

export function getClassicPresets(config?: AppearancePlatformConfig | null): BoardThemeDef[] {
  const disabled = new Set(config?.disabledPresetIds || []);
  return BUILTIN_CLASSIC_IDS
    .filter((id) => !disabled.has(id))
    .map((id) => BOARD_THEMES[id])
    .filter(Boolean);
}

export function resolveBoardTheme(
  id: string | undefined,
  mode: 'classic' | 'cartoon',
  config?: AppearancePlatformConfig | null
): BoardThemeDef {
  const map = getAllBoardThemesMap(config);
  if (id && map[id]) return map[id];
  if (mode === 'cartoon') {
    const defId = config?.defaultCartoonPresetId || 'candy_pop';
    if (map[defId]) return map[defId];
    return BOARD_THEMES.candy_pop;
  }
  return BOARD_THEMES.classic_wood;
}
