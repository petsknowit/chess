import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { getSetting, setSetting, writeAuditLog } from './chessDb.ts';
import { BUILTIN_CARTOON_IDS, BUILTIN_CLASSIC_IDS, DEFAULT_APPEARANCE_CONFIG } from '../chess/appearanceThemes.ts';
import type { AppearancePlatformConfig, BoardThemeDef } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface RouterDeps {
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
}

const VALID_PIECE_KEYS = new Set(['wp', 'wn', 'wb', 'wr', 'wq', 'wk', 'bp', 'bn', 'bb', 'br', 'bq', 'bk']);
const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_DATA_IMAGE = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 480_000) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (SAFE_DATA_IMAGE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getAppearanceConfig(): AppearancePlatformConfig {
  const saved = getSetting<Partial<AppearancePlatformConfig>>('appearance_config', DEFAULT_APPEARANCE_CONFIG);
  return {
    enableClassicMode: saved?.enableClassicMode !== false,
    enableCartoonMode: saved?.enableCartoonMode !== false,
    defaultAppearanceMode: saved?.defaultAppearanceMode === 'classic' ? 'classic' : 'cartoon',
    defaultCartoonPresetId: typeof saved?.defaultCartoonPresetId === 'string' && saved.defaultCartoonPresetId ? saved.defaultCartoonPresetId : 'candy_pop',
    cartoonAccess: saved?.cartoonAccess === 'premium' ? 'premium' : 'free',
    extraPresetsAccess: saved?.extraPresetsAccess === 'premium' ? 'premium' : 'free',
    animationsEnabled: saved?.animationsEnabled !== false,
    effects: {
      moveSlide: saved?.effects?.moveSlide !== false,
      capturePop: saved?.effects?.capturePop !== false,
      checkPulse: saved?.effects?.checkPulse !== false,
      celebrationConfetti: saved?.effects?.celebrationConfetti !== false,
      legalGlow: saved?.effects?.legalGlow !== false,
    },
    customPresets: Array.isArray(saved?.customPresets) ? saved.customPresets : [],
    disabledPresetIds: Array.isArray(saved?.disabledPresetIds) ? saved.disabledPresetIds : [],
    customPieceArt: saved?.customPieceArt && typeof saved.customPieceArt === 'object' ? saved.customPieceArt : {},
  };
}

const configPatchSchema = z.object({
  enableClassicMode: z.boolean().optional(),
  enableCartoonMode: z.boolean().optional(),
  defaultAppearanceMode: z.enum(['classic', 'cartoon']).optional(),
  defaultCartoonPresetId: z.string().min(1).max(60).optional(),
  cartoonAccess: z.enum(['free', 'premium']).optional(),
  extraPresetsAccess: z.enum(['free', 'premium']).optional(),
  animationsEnabled: z.boolean().optional(),
  effects: z
    .object({
      moveSlide: z.boolean().optional(),
      capturePop: z.boolean().optional(),
      checkPulse: z.boolean().optional(),
      celebrationConfetti: z.boolean().optional(),
      legalGlow: z.boolean().optional(),
    })
    .optional(),
  disabledPresetIds: z.array(z.string().min(1).max(60)).max(50).optional(),
});

const presetSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,40}$/).optional(),
  name: z.string().min(2).max(40),
  light: z.string().regex(HEX_COLOR),
  dark: z.string().regex(HEX_COLOR),
  border: z.string().regex(HEX_COLOR),
  coordLight: z.string().regex(HEX_COLOR),
  coordDark: z.string().regex(HEX_COLOR),
  accent: z.string().regex(HEX_COLOR).optional(),
  legalDot: z.string().regex(HEX_COLOR).optional(),
  description: z.string().max(120).optional(),
  premium: z.boolean().optional(),
});

export function createAppearanceRouter(deps: RouterDeps) {
  const router = express.Router();
  const { requireAdmin } = deps;

  // Public appearance configuration for all visitors & signed-in learners
  router.get('/api/appearance/config', (_req, res) => {
    res.json({ config: getAppearanceConfig() });
  });

  // Admin: read full appearance configuration
  router.get('/api/admin/appearance', requireAdmin, (_req, res) => {
    res.json({
      config: getAppearanceConfig(),
      builtinClassicIds: BUILTIN_CLASSIC_IDS,
      builtinCartoonIds: BUILTIN_CARTOON_IDS,
    });
  });

  // Admin: update theme modes, defaults, access tiers, animations & effects
  router.put('/api/admin/appearance', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = configPatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid appearance configuration payload.' });
      return;
    }
    const current = getAppearanceConfig();
    const next: AppearancePlatformConfig = {
      ...current,
      ...parsed.data,
      effects: {
        ...current.effects,
        ...(parsed.data.effects || {}),
      },
    };
    if (!next.enableClassicMode && !next.enableCartoonMode) {
      res.status(400).json({ error: 'At least one theme mode (Classic or Cartoon) must remain enabled.' });
      return;
    }
    if (next.defaultAppearanceMode === 'classic' && !next.enableClassicMode) {
      next.defaultAppearanceMode = 'cartoon';
    }
    if (next.defaultAppearanceMode === 'cartoon' && !next.enableCartoonMode) {
      next.defaultAppearanceMode = 'classic';
    }
    setSetting('appearance_config', next);
    writeAuditLog(
      req.userId || 'admin',
      'Admin',
      'appearance.config_updated',
      'appearance_config',
      JSON.stringify({
        enableClassicMode: next.enableClassicMode,
        enableCartoonMode: next.enableCartoonMode,
        defaultAppearanceMode: next.defaultAppearanceMode,
        cartoonAccess: next.cartoonAccess,
      })
    );
    res.json({ ok: true, config: next });
  });

  // Admin: add or update a custom cartoon board color preset
  router.post('/api/admin/appearance/presets', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = presetSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid preset name and hex colors.' });
      return;
    }
    const current = getAppearanceConfig();
    const slug =
      parsed.data.id ||
      `custom_${parsed.data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 26)}_${Date.now().toString(36).slice(-4)}`;

    const preset: BoardThemeDef = {
      id: slug,
      name: parsed.data.name.trim(),
      light: parsed.data.light,
      dark: parsed.data.dark,
      border: parsed.data.border,
      coordLight: parsed.data.coordLight,
      coordDark: parsed.data.coordDark,
      accent: parsed.data.accent || parsed.data.border,
      legalDot: parsed.data.legalDot || parsed.data.accent || parsed.data.border,
      selectedBg: `${parsed.data.accent || '#F59E0B'}66`,
      lastMoveBg: `${parsed.data.dark}55`,
      gradient: `linear-gradient(135deg, ${parsed.data.border} 0%, ${parsed.data.dark} 60%, ${parsed.data.light} 100%)`,
      description: parsed.data.description?.trim() || 'Custom studio board theme.',
      category: 'cartoon',
      isCustom: true,
      premium: Boolean(parsed.data.premium),
    };

    const nextPresets = [
      ...current.customPresets.filter((p) => p.id !== preset.id),
      preset,
    ];
    const nextDisabled = current.disabledPresetIds.filter((d) => d !== preset.id);
    const next: AppearancePlatformConfig = {
      ...current,
      customPresets: nextPresets,
      disabledPresetIds: nextDisabled,
    };
    setSetting('appearance_config', next);
    writeAuditLog(req.userId || 'admin', 'Admin', 'appearance.preset_saved', preset.id, preset.name);
    res.json({ ok: true, preset, config: next });
  });

  // Admin: remove a custom preset or disable/restore a built-in preset
  router.delete('/api/admin/appearance/presets/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const current = getAppearanceConfig();
    const isCustom = current.customPresets.some((p) => p.id === id);
    const next: AppearancePlatformConfig = {
      ...current,
      customPresets: isCustom ? current.customPresets.filter((p) => p.id !== id) : current.customPresets,
      disabledPresetIds: isCustom
        ? current.disabledPresetIds.filter((d) => d !== id)
        : Array.from(new Set([...current.disabledPresetIds, id])),
    };
    setSetting('appearance_config', next);
    writeAuditLog(req.userId || 'admin', 'Admin', 'appearance.preset_removed', id, isCustom ? 'deleted_custom' : 'disabled_builtin');
    res.json({ ok: true, config: next });
  });

  // Admin: upload/replace artwork URL or base64 image for a specific cartoon piece
  router.post('/api/admin/appearance/piece-art', requireAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      pieceKey: z.string().min(2).max(2),
      imageUrl: z.string().min(1).max(480_000),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success || !VALID_PIECE_KEYS.has(parsed.data.pieceKey)) {
      res.status(400).json({ error: 'Invalid piece key (expected wp, wn, wb, wr, wq, wk, bp, bn, bb, br, bq, or bk).' });
      return;
    }
    if (!isSafeImageUrl(parsed.data.imageUrl)) {
      res.status(400).json({ error: 'Provide a valid HTTPS image URL, local path, or PNG/WebP/JPG/SVG image file under 350 KB.' });
      return;
    }
    const current = getAppearanceConfig();
    const next: AppearancePlatformConfig = {
      ...current,
      customPieceArt: {
        ...current.customPieceArt,
        [parsed.data.pieceKey]: parsed.data.imageUrl.trim(),
      },
    };
    setSetting('appearance_config', next);
    writeAuditLog(req.userId || 'admin', 'Admin', 'appearance.piece_art_updated', parsed.data.pieceKey, 'Custom piece uploaded');
    res.json({ ok: true, config: next });
  });

  // Admin: reset a piece artwork back to built-in original cartoon SVG
  router.delete('/api/admin/appearance/piece-art/:pieceKey', requireAdmin, (req: AuthedRequest, res) => {
    const pieceKey = String(req.params.pieceKey);
    const current = getAppearanceConfig();
    const nextArt = { ...current.customPieceArt };
    delete nextArt[pieceKey];
    const next: AppearancePlatformConfig = {
      ...current,
      customPieceArt: nextArt,
    };
    setSetting('appearance_config', next);
    writeAuditLog(req.userId || 'admin', 'Admin', 'appearance.piece_art_reset', pieceKey, 'Restored built-in cartoon SVG');
    res.json({ ok: true, config: next });
  });

  return router;
}
