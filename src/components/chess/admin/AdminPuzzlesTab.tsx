import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { Plus, Shuffle, Star, Trash2, Check, X } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { InteractiveLessonBoard, type BoardPieceMap } from '../InteractiveLessonBoard.tsx';
import type { BoardPreferences } from '../../../chess/types.ts';
import type { PieceType } from '../../../chess/beginnerCurriculum.ts';

interface AdminPuzzlesTabProps {
  preferences: BoardPreferences;
  onNotify: (msg: string) => void;
}

interface PuzzleRow {
  id: string;
  title: string;
  theme: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  fen: string;
  solution_san: string;
  hint: string;
  explanation: string;
  is_daily: number;
  active: number;
  attempts: number;
  solved: number;
}

function fenToPieces(fen: string): BoardPieceMap | null {
  try {
    const chess = new Chess(fen);
    const map: BoardPieceMap = {};
    const board = chess.board();
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = board[r][f];
        if (sq) {
          map[`${files[f]}${8 - r}`] = { type: sq.type as PieceType, color: sq.color };
        }
      }
    }
    return map;
  } catch {
    return null;
  }
}

export const AdminPuzzlesTab: React.FC<AdminPuzzlesTabProps> = ({ preferences, onNotify }) => {
  const [puzzles, setPuzzles] = useState<PuzzleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PuzzleRow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState('');
  const [theme, setTheme] = useState('Fork');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [fen, setFen] = useState('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  const [solutionSan, setSolutionSan] = useState('Qxf7#');
  const [hint, setHint] = useState('');
  const [explanation, setExplanation] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminPuzzles();
      const rows = res.puzzles as unknown as PuzzleRow[];
      setPuzzles(rows);
      if (!selected && rows.length > 0) setSelected(rows[0]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load puzzles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fenToPieces(fen)) {
      onNotify('Invalid FEN string. Check piece placement and turn.');
      return;
    }
    try {
      await academyApi.adminCreatePuzzle({
        title,
        theme,
        difficulty,
        fen,
        solutionSan,
        hint,
        explanation,
        active: true,
      });
      setTitle('');
      setHint('');
      setExplanation('');
      setShowCreate(false);
      onNotify('Puzzle created.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create puzzle.');
    }
  };

  const handleSetDaily = async (id: string) => {
    try {
      await academyApi.adminSetDailyPuzzle(id);
      onNotify('Updated Puzzle of the Day.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to set daily puzzle.');
    }
  };

  const handleRandomize = async () => {
    try {
      const res = await academyApi.adminRandomizeDailyPuzzle();
      onNotify(`Daily puzzle set to: ${res.puzzle.title}`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to randomize daily puzzle.');
    }
  };

  const handleToggleActive = async (p: PuzzleRow) => {
    try {
      await academyApi.adminUpdatePuzzle(p.id, { active: p.active !== 1 });
      onNotify(p.active === 1 ? 'Puzzle paused.' : 'Puzzle activated.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update puzzle.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await academyApi.adminDeletePuzzle(id);
      setConfirmDeleteId(null);
      if (selected?.id === id) setSelected(null);
      onNotify('Puzzle deleted.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const previewPieces = showCreate ? fenToPieces(fen) : selected ? fenToPieces(selected.fen) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Tactical Puzzles Library</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Manage tactical puzzles, preview FEN positions, and schedule the Puzzle of the Day.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRandomize()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <Shuffle className="h-3.5 w-3.5" /> Randomize Daily
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827]"
          >
            {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showCreate ? 'Cancel' : 'New Puzzle'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 lg:grid-cols-3 dark:border-slate-700/60 dark:bg-[#182235]"
        >
          <div className="space-y-3 lg:col-span-2">
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Puzzle title"
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                placeholder="Theme (Fork, Pin, Mate in 1...)"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <input
                required
                value={solutionSan}
                onChange={(e) => setSolutionSan(e.target.value)}
                placeholder="Solution move in SAN (e.g. Qxf7#)"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </div>
            <input
              required
              value={fen}
              onChange={(e) => setFen(e.target.value)}
              placeholder="FEN position"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <input
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="Optional learner hint"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <textarea
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              rows={2}
              placeholder="Solution explanation"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]"
            >
              Save Puzzle
            </button>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-[#101827]">
            {previewPieces ? (
              <div className="w-full max-w-[220px]">
                <InteractiveLessonBoard pieces={previewPieces} preferences={preferences} interactive={false} />
              </div>
            ) : (
              <p className="text-xs text-red-500">Invalid FEN preview</p>
            )}
            <p className="mt-2 text-[11px] text-slate-500 dark:text-[#AAB7C9]">Live FEN preview</p>
          </div>
        </form>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white lg:col-span-2 dark:border-slate-700/60 dark:bg-[#182235]">
          {loading ? (
            <p className="p-6 text-xs text-slate-500">Loading puzzles...</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Puzzle</th>
                  <th className="px-3 py-3 font-semibold">Theme</th>
                  <th className="px-3 py-3 font-semibold">Solution</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {puzzles.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className={`cursor-pointer transition hover:bg-slate-50 dark:hover:bg-[#202D42]/60 ${
                      selected?.id === p.id ? 'bg-amber-50/70 dark:bg-[#202D42]' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {p.is_daily === 1 && <Star className="h-3.5 w-3.5 shrink-0 fill-[#E5B85C] text-[#E5B85C]" />}
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{p.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{p.difficulty}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-[#AAB7C9]">{p.theme}</td>
                    <td className="px-3 py-3 font-mono font-semibold text-amber-700 dark:text-[#E5B85C]">
                      {p.solution_san}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleActive(p);
                        }}
                        className={`text-[11px] font-semibold ${
                          p.active === 1 ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-slate-400'
                        }`}
                      >
                        {p.active === 1 ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        {p.is_daily !== 1 && (
                          <button
                            type="button"
                            onClick={() => void handleSetDaily(p.id)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
                          >
                            Set Daily
                          </button>
                        )}
                        {confirmDeleteId === p.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDelete(p.id)}
                              className="rounded-lg bg-red-600 p-1 text-white"
                              aria-label="Confirm delete"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 p-1 text-slate-500"
                              aria-label="Cancel delete"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="rounded-lg p-1 text-slate-400 hover:text-red-500"
                            aria-label="Delete puzzle"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Selected Puzzle Inspector */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{selected.title}</h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    {selected.theme} · {selected.difficulty}
                  </p>
                </div>
                {selected.is_daily === 1 && (
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-[#E5B85C]">Daily</span>
                )}
              </div>
              {fenToPieces(selected.fen) && (
                <div className="mx-auto max-w-[260px]">
                  <InteractiveLessonBoard
                    pieces={fenToPieces(selected.fen)!}
                    preferences={preferences}
                    interactive={false}
                  />
                </div>
              )}
              <div className="space-y-1.5 text-xs">
                <p className="text-slate-600 dark:text-[#AAB7C9]">
                  <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Best move:</span>{' '}
                  <span className="font-mono text-amber-700 dark:text-[#E5B85C]">{selected.solution_san}</span>
                </p>
                {selected.hint && (
                  <p className="text-slate-600 dark:text-[#AAB7C9]">
                    <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Hint:</span> {selected.hint}
                  </p>
                )}
                {selected.explanation && (
                  <p className="text-slate-500 dark:text-[#AAB7C9]">{selected.explanation}</p>
                )}
                <p className="pt-1 font-mono text-[11px] text-slate-400 break-all">{selected.fen}</p>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500">Select a puzzle to inspect its board position.</p>
          )}
        </div>
      </div>
    </div>
  );
};
