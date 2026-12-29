import React, { useEffect, useState } from 'react';
import { Coins, Plus, ShieldCheck, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { MiniChessPreview } from '../MiniChessPreview.tsx';
import { AdminFreeAllowancesPanel } from './AdminFreeAllowancesPanel.tsx';
import { AdminPointsGrantCard } from './AdminPointsGrantCard.tsx';
import type { AdminUserRow, BoardThemeId, Opening, PieceStyleId, PointRule, PointsSummary } from '../../../chess/types.ts';

interface AdminOpeningsPointsTabProps {
  openings: Opening[];
  currentUserId: string;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  onRefreshOpenings: () => void;
  onNotify: (msg: string) => void;
  onOwnPointsChanged?: (summary: PointsSummary, pointsBalance: number) => void;
}

export const AdminOpeningsPointsTab: React.FC<AdminOpeningsPointsTabProps> = ({
  openings,
  currentUserId,
  boardTheme,
  pieceStyle,
  onRefreshOpenings,
  onNotify,
  onOwnPointsChanged,
}) => {
  const [rules, setRules] = useState<PointRule[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [subTab, setSubTab] = useState<'openings' | 'allowances' | 'points'>('openings');
  const [editingOp, setEditingOp] = useState<Opening | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [eco, setEco] = useState('C00');
  const [side, setSide] = useState<'White' | 'Black'>('White');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [summary, setSummary] = useState('');
  const [variationName, setVariationName] = useState('Mainline');
  const [movesCsv, setMovesCsv] = useState('e4 e5 Nf3 Nc6');
  const [explanation, setExplanation] = useState('');
  const [creating, setCreating] = useState(false);

  const loadRules = async () => {
    try {
      const res = await academyApi.adminPointRules();
      setRules(res.rules);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load point rules.');
    }
  };

  const loadUsers = async () => {
    try {
      const res = await academyApi.adminUsers();
      setUsers(res.users);
    } catch {
      // non-fatal if admin lacks users.manage
    }
  };

  useEffect(() => {
    void loadRules();
    void loadUsers();
  }, []);

  const handleSaveRule = async (r: PointRule, patch: Partial<PointRule>) => {
    try {
      const res = await academyApi.adminUpdatePointRule(r.id, patch);
      setRules((prev) => prev.map((x) => (x.id === r.id ? res.rule : x)));
      onNotify(`Saved rule: ${res.rule.label} (${res.rule.points} pts).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update rule.');
    }
  };

  const handleCreateOpening = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await academyApi.adminCreateOpening({
        name,
        eco,
        side,
        difficulty,
        summary,
        published: true,
        variationName,
        movesCsv,
        explanation,
      });
      setName('');
      setSummary('');
      setExplanation('');
      setShowCreate(false);
      onRefreshOpenings();
      onNotify('Created & legally validated new opening.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create opening.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOp) return;
    try {
      await academyApi.adminConfigOpening(editingOp.id, {
        name: editingOp.name,
        summary: editingOp.summary,
        difficulty: editingOp.difficulty,
        requiredPoints: editingOp.requiredPoints ?? 0,
        premium: Boolean(editingOp.premium),
        availableToAll: Boolean(editingOp.availableToAll),
        hiddenUntilUnlocked: Boolean(editingOp.hiddenUntilUnlocked),
        allowPreview: editingOp.allowPreview !== false,
        prerequisiteOpeningId: editingOp.prerequisiteOpeningId || null,
        promoTag: editingOp.promoTag || null,
        accessDurationDays: editingOp.accessDurationDays || null,
        coursePriceCents: editingOp.coursePriceCents ?? 0,
        published: editingOp.published,
      });
      setEditingOp(null);
      onRefreshOpenings();
      onNotify(`Saved progression rules for ${editingOp.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save opening config.');
    }
  };

  const handleDeleteOpening = async (id: string) => {
    try {
      await academyApi.adminDeleteOpening(id);
      onRefreshOpenings();
      onNotify('Opening deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
          <button
            type="button"
            onClick={() => setSubTab('openings')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'openings' ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Opening Access ({openings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('allowances')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'allowances' ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Free Allowances
          </button>
          <button
            type="button"
            onClick={() => setSubTab('points')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'points' ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <Coins className="h-3.5 w-3.5" /> Point Reward Rules ({rules.length})
          </button>
        </div>

        {subTab === 'openings' && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827]"
          >
            <Plus className="h-3.5 w-3.5" /> New Opening
          </button>
        )}
      </div>

      {subTab === 'allowances' ? (
        <AdminFreeAllowancesPanel
          openings={openings}
          onRefreshOpenings={onRefreshOpenings}
          onNotify={onNotify}
        />
      ) : subTab === 'openings' ? (
        <div className="space-y-4">
          {showCreate && (
            <form
              onSubmit={handleCreateOpening}
              className="rounded-2xl border border-[#E5B85C]/40 bg-white p-4 space-y-3 dark:bg-[#202D42]"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                Create Opening (Validated with chess.js)
              </h3>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Opening name" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
                <input value={eco} onChange={(e) => setEco(e.target.value)} required placeholder="ECO (e.g. C50)" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
                <select value={side} onChange={(e) => setSide(e.target.value as 'White' | 'Black')} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                  <option value="White">White</option>
                  <option value="Black">Black</option>
                </select>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
              <input value={summary} onChange={(e) => setSummary(e.target.value)} required placeholder="Summary (10+ characters)" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <input value={variationName} onChange={(e) => setVariationName(e.target.value)} required placeholder="Variation name" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
                <input value={movesCsv} onChange={(e) => setMovesCsv(e.target.value)} required placeholder="SAN moves: e4 e5 Nf3 Nc6 Bc4" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              </div>
              <input value={explanation} onChange={(e) => setExplanation(e.target.value)} required placeholder="Strategic explanation" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
                <button type="submit" disabled={creating} className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827]">
                  {creating ? 'Validating...' : 'Validate & Publish'}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {openings.map((op) => (
              <div key={op.id} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
                <MiniChessPreview
                  moves={op.variations[0]?.moves.slice(0, 4).map((m) => m.san) || []}
                  orientation={op.side === 'Black' ? 'b' : 'w'}
                  boardTheme={boardTheme}
                  pieceStyle={pieceStyle}
                  className="w-20 h-20"
                />
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC] truncate">{op.name}</h4>
                      <span className={`text-[11px] font-semibold ${op.published ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-slate-400'}`}>
                        {op.published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9] tabular-nums">
                      {op.eco} · {op.requiredPoints ?? 0} pts · {op.premium ? 'Premium' : 'Free'} · ${((op.coursePriceCents ?? 0) / 100).toFixed(2)}
                      {op.availableToAll ? ' · Available to all' : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-amber-600 dark:text-[#E5B85C]">{op.promoTag || ''}</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingOp({ ...op })}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                      >
                        Configure
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteOpening(op.id)}
                        className="rounded-lg p-1 text-red-500 hover:bg-red-500/10"
                        aria-label="Delete opening"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <AdminPointsGrantCard
            users={users}
            currentUserId={currentUserId}
            onNotify={onNotify}
            onAdjusted={loadUsers}
            onOwnPointsChanged={onOwnPointsChanged}
          />
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]">
            <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
              <tr>
                <th className="p-3 font-semibold">Activity</th>
                <th className="p-3 font-semibold">Category</th>
                <th className="p-3 font-semibold">Points</th>
                <th className="p-3 font-semibold">Repeatable</th>
                <th className="p-3 font-semibold">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="p-3">
                    <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{r.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{r.description}</div>
                  </td>
                  <td className="p-3 text-slate-500 dark:text-[#AAB7C9]">{r.category}</td>
                  <td className="p-3">
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={r.points}
                      onChange={(e) =>
                        setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, points: Number(e.target.value) } : x)))
                      }
                      onBlur={(e) => void handleSaveRule(r, { points: Number(e.target.value) })}
                      className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={r.repeatable}
                      onChange={(e) => void handleSaveRule(r, { repeatable: e.target.checked })}
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(e) => void handleSaveRule(r, { enabled: e.target.checked })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Opening Progression Config Modal */}
      {editingOp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveConfig}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 dark:border-[#2C3E57] dark:bg-[#182235]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Configure {editingOp.name}</h3>
              <button type="button" onClick={() => setEditingOp(null)} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Required Points</span>
                <input
                  type="number"
                  min={0}
                  value={editingOp.requiredPoints ?? 0}
                  onChange={(e) => setEditingOp({ ...editingOp, requiredPoints: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Course Price (USD cents)</span>
                <input
                  type="number"
                  min={0}
                  value={editingOp.coursePriceCents ?? 0}
                  onChange={(e) => setEditingOp({ ...editingOp, coursePriceCents: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Promo Tag (optional)</span>
                <input
                  value={editingOp.promoTag || ''}
                  onChange={(e) => setEditingOp({ ...editingOp, promoTag: e.target.value || null })}
                  placeholder="e.g. Best Seller"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Access Duration (days, empty = permanent)</span>
                <input
                  type="number"
                  min={1}
                  value={editingOp.accessDurationDays ?? ''}
                  onChange={(e) => setEditingOp({ ...editingOp, accessDurationDays: e.target.value ? Number(e.target.value) : null })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-500">Prerequisite Opening</span>
                <select
                  value={editingOp.prerequisiteOpeningId || ''}
                  onChange={(e) => setEditingOp({ ...editingOp, prerequisiteOpeningId: e.target.value || null })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                >
                  <option value="">None</option>
                  {openings.filter((o) => o.id !== editingOp.id).map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-200">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={editingOp.published} onChange={(e) => setEditingOp({ ...editingOp, published: e.target.checked })} /> Published</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(editingOp.premium)} onChange={(e) => setEditingOp({ ...editingOp, premium: e.target.checked })} /> Premium Only</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(editingOp.availableToAll)} onChange={(e) => setEditingOp({ ...editingOp, availableToAll: e.target.checked })} /> Available to All</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(editingOp.hiddenUntilUnlocked)} onChange={(e) => setEditingOp({ ...editingOp, hiddenUntilUnlocked: e.target.checked })} /> Hide Until Unlocked</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={editingOp.allowPreview !== false} onChange={(e) => setEditingOp({ ...editingOp, allowPreview: e.target.checked })} /> Allow Preview</label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
              <button type="button" onClick={() => setEditingOp(null)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827]">Save Configuration</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
