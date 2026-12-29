import React, { useEffect, useState } from 'react';
import { Check, Eye, Palette, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { useAppearance } from '../../../context/AppearanceContext.tsx';
import { ChessPieceIcon } from '../../../chess/pieces.tsx';
import { BUILTIN_CARTOON_IDS, DEFAULT_APPEARANCE_CONFIG } from '../../../chess/appearanceThemes.ts';
import { BOARD_THEMES, type AppearancePlatformConfig, type BoardThemeDef } from '../../../chess/types.ts';
import { MiniChessPreview } from '../MiniChessPreview.tsx';

interface AdminAppearanceTabProps {
  onNotify: (msg: string) => void;
}

const PIECE_KEYS: { key: string; color: 'w' | 'b'; type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; label: string }[] = [
  { key: 'wk', color: 'w', type: 'k', label: 'White King' },
  { key: 'wq', color: 'w', type: 'q', label: 'White Queen' },
  { key: 'wr', color: 'w', type: 'r', label: 'White Rook' },
  { key: 'wb', color: 'w', type: 'b', label: 'White Bishop' },
  { key: 'wn', color: 'w', type: 'n', label: 'White Knight' },
  { key: 'wp', color: 'w', type: 'p', label: 'White Pawn' },
  { key: 'bk', color: 'b', type: 'k', label: 'Black King' },
  { key: 'bq', color: 'b', type: 'q', label: 'Black Queen' },
  { key: 'br', color: 'b', type: 'r', label: 'Black Rook' },
  { key: 'bb', color: 'b', type: 'b', label: 'Black Bishop' },
  { key: 'bn', color: 'b', type: 'n', label: 'Black Knight' },
  { key: 'bp', color: 'b', type: 'p', label: 'Black Pawn' },
];

export const AdminAppearanceTab: React.FC<AdminAppearanceTabProps> = ({ onNotify }) => {
  const { setConfig: setLiveConfig } = useAppearance();
  const [cfg, setCfg] = useState<AppearancePlatformConfig>(DEFAULT_APPEARANCE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewPresetId, setPreviewPresetId] = useState<string>('candy_pop');

  // Add custom preset form
  const [newName, setNewName] = useState('');
  const [newLight, setNewLight] = useState('#FFF5F7');
  const [newDark, setNewDark] = useState('#F472B6');
  const [newBorder, setNewBorder] = useState('#BE185D');
  const [newCoordLight, setNewCoordLight] = useState('#9D174D');
  const [newCoordDark, setNewCoordDark] = useState('#FFF5F7');
  const [newDesc, setNewDesc] = useState('');
  const [newPremium, setNewPremium] = useState(false);

  // Piece artwork URL override input
  const [selectedPieceKey, setSelectedPieceKey] = useState('wk');
  const [pieceUrlInput, setPieceUrlInput] = useState('');

  useEffect(() => {
    let active = true;
    academyApi
      .adminGetAppearance()
      .then((res) => {
        if (!active) return;
        setCfg(res.config);
        setPreviewPresetId(res.config.defaultCartoonPresetId || 'candy_pop');
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const syncConfig = (next: AppearancePlatformConfig) => {
    setCfg(next);
    setLiveConfig(next);
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const res = await academyApi.adminSaveAppearance({
        enableClassicMode: cfg.enableClassicMode,
        enableCartoonMode: cfg.enableCartoonMode,
        defaultAppearanceMode: cfg.defaultAppearanceMode,
        defaultCartoonPresetId: cfg.defaultCartoonPresetId,
        cartoonAccess: cfg.cartoonAccess,
        extraPresetsAccess: cfg.extraPresetsAccess,
        animationsEnabled: cfg.animationsEnabled,
        effects: cfg.effects,
        disabledPresetIds: cfg.disabledPresetIds,
      });
      syncConfig(res.config);
      onNotify('Appearance & theme settings saved and published.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save appearance settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const res = await academyApi.adminSaveAppearancePreset({
        name: newName.trim(),
        light: newLight,
        dark: newDark,
        border: newBorder,
        coordLight: newCoordLight,
        coordDark: newCoordDark,
        description: newDesc.trim() || undefined,
        premium: newPremium,
      });
      syncConfig(res.config);
      setPreviewPresetId(res.preset.id);
      setNewName('');
      setNewDesc('');
      onNotify(`Added custom board preset "${res.preset.name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add preset.');
    }
  };

  const handleDeleteOrDisablePreset = async (id: string) => {
    try {
      const res = await academyApi.adminDeleteAppearancePreset(id);
      syncConfig(res.config);
      onNotify('Preset removed from active selector.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove preset.');
    }
  };

  const handleRestoreBuiltin = async (id: string) => {
    const nextDisabled = cfg.disabledPresetIds.filter((d) => d !== id);
    try {
      const res = await academyApi.adminSaveAppearance({ disabledPresetIds: nextDisabled });
      syncConfig(res.config);
      onNotify('Preset restored.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restore preset.');
    }
  };

  const handleUploadPieceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350_000) {
      onNotify('Please choose an image file smaller than 350 KB (SVG/WebP/PNG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const res = await academyApi.adminUploadPieceArt(selectedPieceKey, dataUrl);
        syncConfig(res.config);
        onNotify(`Updated custom artwork for ${selectedPieceKey.toUpperCase()}.`);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePieceUrl = async () => {
    if (!pieceUrlInput.trim()) return;
    try {
      const res = await academyApi.adminUploadPieceArt(selectedPieceKey, pieceUrlInput.trim());
      syncConfig(res.config);
      setPieceUrlInput('');
      onNotify(`Updated custom artwork URL for ${selectedPieceKey.toUpperCase()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid artwork URL.');
    }
  };

  const handleResetPieceArt = async (pieceKey: string) => {
    try {
      const res = await academyApi.adminResetPieceArt(pieceKey);
      syncConfig(res.config);
      onNotify(`Restored built-in cartoon SVG for ${pieceKey.toUpperCase()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reset failed.');
    }
  };

  const allCartoonPresets: BoardThemeDef[] = [
    ...BUILTIN_CARTOON_IDS.map((id) => BOARD_THEMES[id]).filter(Boolean),
    ...cfg.customPresets,
  ];

  if (loading) {
    return <p className="py-8 text-center text-xs text-slate-400">Loading appearance settings…</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Palette className="h-5 w-5 text-pink-400" />
            Appearance and Theme Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Control Classic &amp; Cartoon modes, default theme, custom board presets, animations, and piece artwork.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSaveSettings}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] hover:bg-[#f0ca75] disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving…' : 'Publish Changes'}
        </button>
      </div>

      {/* Mode Toggles + Live Preview */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Theme Modes &amp; Access</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold dark:border-slate-700">
              <span>Enable Classic Mode</span>
              <input
                type="checkbox"
                checked={cfg.enableClassicMode}
                onChange={(e) => setCfg({ ...cfg, enableClassicMode: e.target.checked })}
                className="h-4 w-4 accent-[#E5B85C]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold dark:border-slate-700">
              <span>Enable Cartoon Mode</span>
              <input
                type="checkbox"
                checked={cfg.enableCartoonMode}
                onChange={(e) => setCfg({ ...cfg, enableCartoonMode: e.target.checked })}
                className="h-4 w-4 accent-pink-500"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">Default Theme (New Users)</label>
              <select
                value={cfg.defaultAppearanceMode}
                onChange={(e) => setCfg({ ...cfg, defaultAppearanceMode: e.target.value as 'classic' | 'cartoon' })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-600 dark:bg-[#101827]"
              >
                <option value="cartoon">Cartoon Chess</option>
                <option value="classic">Classic Chess</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">Default Cartoon Preset</label>
              <select
                value={cfg.defaultCartoonPresetId}
                onChange={(e) => {
                  setCfg({ ...cfg, defaultCartoonPresetId: e.target.value });
                  setPreviewPresetId(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-600 dark:bg-[#101827]"
              >
                {allCartoonPresets.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">Cartoon Mode Access</label>
              <select
                value={cfg.cartoonAccess}
                onChange={(e) => setCfg({ ...cfg, cartoonAccess: e.target.value as 'free' | 'premium' })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-600 dark:bg-[#101827]"
              >
                <option value="free">Free for all players</option>
                <option value="premium">Premium members only</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 uppercase">Extra Board Presets</label>
              <select
                value={cfg.extraPresetsAccess}
                onChange={(e) => setCfg({ ...cfg, extraPresetsAccess: e.target.value as 'free' | 'premium' })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-600 dark:bg-[#101827]"
              >
                <option value="free">All presets free</option>
                <option value="premium">Presets 5+ Premium only</option>
              </select>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-700/60">
            <h4 className="mb-2.5 text-xs font-bold text-slate-700 uppercase dark:text-[#AAB7C9]">
              Global Animation &amp; Effect Controls
            </h4>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]">
                <span>Master Animations</span>
                <input
                  type="checkbox"
                  checked={cfg.animationsEnabled}
                  onChange={(e) => setCfg({ ...cfg, animationsEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#E5B85C]"
                />
              </label>
              {(
                [
                  ['moveSlide', 'Move Slide'],
                  ['capturePop', 'Capture Pop'],
                  ['checkPulse', 'Check Pulse'],
                  ['celebrationConfetti', 'Win / Mastery Confetti'],
                  ['legalGlow', 'Legal Move Glow'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={cfg.effects[key]}
                    onChange={(e) => setCfg({ ...cfg, effects: { ...cfg.effects, [key]: e.target.checked } })}
                    className="h-4 w-4 accent-pink-500"
                  />
                </label>
              ))}
            </div>
          </div>
        </section>

        {/* Live Preview Panel */}
        <section className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase">
            <Eye className="h-3.5 w-3.5" /> Live Theme Preview
          </p>
          <MiniChessPreview
            moves={['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']}
            boardTheme={previewPresetId}
            pieceStyle="cartoon"
            forceMode="cartoon"
            className="h-56 w-56 rounded-2xl shadow-lg"
          />
          <p className="mt-3 text-xs font-semibold text-slate-700 dark:text-[#F8FAFC]">
            {allCartoonPresets.find((p) => p.id === previewPresetId)?.name || 'Candy Pop'}
          </p>
        </section>
      </div>

      {/* Board Presets Management */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Cartoon Board Presets</h3>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {allCartoonPresets.map((p) => {
            const disabled = cfg.disabledPresetIds.includes(p.id);
            return (
              <div
                key={p.id}
                className={`rounded-xl border p-2.5 ${disabled ? 'opacity-50 border-dashed border-slate-400' : 'border-slate-200 dark:border-slate-700'}`}
              >
                <button
                  type="button"
                  onClick={() => setPreviewPresetId(p.id)}
                  className="mb-2 grid h-10 w-full grid-cols-4 overflow-hidden rounded-lg border-2"
                  style={{ borderColor: p.border }}
                >
                  <div style={{ backgroundColor: p.light }} />
                  <div style={{ backgroundColor: p.dark }} />
                  <div style={{ backgroundColor: p.light }} />
                  <div style={{ backgroundColor: p.dark }} />
                </button>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-slate-800 dark:text-[#F8FAFC]">
                    {p.name} {p.isCustom ? '(Custom)' : ''}
                  </span>
                  {disabled ? (
                    <button
                      type="button"
                      onClick={() => handleRestoreBuiltin(p.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500"
                    >
                      <RotateCcw className="h-3 w-3" /> Restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDeleteOrDisablePreset(p.id)}
                      className="rounded-md p-1 text-red-400 hover:bg-red-500/15"
                      title={p.isCustom ? 'Delete preset' : 'Hide preset'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Custom Board Preset Form */}
        <form onSubmit={handleAddPreset} className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700 dark:bg-[#101827]">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Preset Name</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Berry Sorbet"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-[#182235]"
            />
          </div>
          <div className="flex items-end gap-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500">Light</label>
              <input type="color" value={newLight} onChange={(e) => setNewLight(e.target.value)} className="h-8 w-10 rounded" />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500">Dark</label>
              <input type="color" value={newDark} onChange={(e) => setNewDark(e.target.value)} className="h-8 w-10 rounded" />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500">Border</label>
              <input type="color" value={newBorder} onChange={(e) => setNewBorder(e.target.value)} className="h-8 w-10 rounded" />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-500">Coord</label>
              <input
                type="color"
                value={newCoordLight}
                onChange={(e) => {
                  setNewCoordLight(e.target.value);
                  setNewCoordDark('#FFFFFF');
                }}
                className="h-8 w-10 rounded"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Description</label>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-[#182235]"
            />
          </div>
          <div className="flex items-end justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={newPremium} onChange={(e) => setNewPremium(e.target.checked)} className="accent-[#E5B85C]" />
              Pro only
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-pink-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-pink-400"
            >
              <Plus className="h-3.5 w-3.5" /> Add Preset
            </button>
          </div>
        </form>
      </section>

      {/* Cartoon Piece Artwork Management */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Cartoon Chess Piece Artwork</h3>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PIECE_KEYS.map((p) => {
            const customUrl = cfg.customPieceArt?.[p.key] || null;
            const active = selectedPieceKey === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => setSelectedPieceKey(p.key)}
                className={`flex flex-col items-center rounded-xl border p-2 transition ${
                  active ? 'border-pink-400 bg-pink-500/10' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="h-10 w-10">
                  <ChessPieceIcon type={p.type} color={p.color} style="cartoon" customArtUrl={customUrl} />
                </div>
                <span className="mt-1 text-[10px] font-semibold text-slate-600 dark:text-[#AAB7C9]">
                  {p.label.replace('White ', 'W ').replace('Black ', 'B ')}
                </span>
                {customUrl && <Check className="mt-0.5 h-3 w-3 text-emerald-500" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3.5 dark:bg-[#101827]">
          <span className="text-xs font-bold text-slate-700 dark:text-[#F8FAFC]">
            Replace {PIECE_KEYS.find((p) => p.key === selectedPieceKey)?.label}:
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-bold text-[#101827] hover:bg-[#f0ca75]">
            <Upload className="h-3.5 w-3.5" /> Upload SVG/PNG/WebP
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleUploadPieceFile} className="hidden" />
          </label>
          <input
            type="url"
            value={pieceUrlInput}
            onChange={(e) => setPieceUrlInput(e.target.value)}
            placeholder="Or paste HTTPS image URL"
            className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-[#182235]"
          />
          <button
            type="button"
            onClick={handleSavePieceUrl}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-700"
          >
            Apply URL
          </button>
          {cfg.customPieceArt?.[selectedPieceKey] && (
            <button
              type="button"
              onClick={() => handleResetPieceArt(selectedPieceKey)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-400/50 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/10"
            >
              <RotateCcw className="h-3 w-3" /> Reset Default
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
