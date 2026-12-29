import React, { useEffect, useState } from 'react';
import { Check, Plus, Star, Trash2, X } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminGamesTabProps {
  onNotify: (msg: string) => void;
}

interface GameRow {
  id: string;
  title: string;
  white_player: string;
  black_player: string;
  event: string;
  year: number;
  result: string;
  opening_eco: string;
  pgn: string;
  notes: string;
  featured: number;
  access_tier: 'free' | 'premium';
}

export const AdminGamesTab: React.FC<AdminGamesTabProps> = ({ onNotify }) => {
  const [games, setGames] = useState<GameRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selected, setSelected] = useState<GameRow | null>(null);

  const [title, setTitle] = useState('');
  const [whitePlayer, setWhitePlayer] = useState('');
  const [blackPlayer, setBlackPlayer] = useState('');
  const [event, setEvent] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [result, setResult] = useState('1-0');
  const [openingEco, setOpeningEco] = useState('');
  const [pgn, setPgn] = useState('');
  const [notes, setNotes] = useState('');
  const [accessTier, setAccessTier] = useState<'free' | 'premium'>('free');
  const [featured, setFeatured] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminGames();
      const rows = res.games as unknown as GameRow[];
      setGames(rows);
      if (!selected && rows.length > 0) setSelected(rows[0]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load games.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await academyApi.adminCreateGame({
        title,
        whitePlayer,
        blackPlayer,
        event,
        year: Number(year) || new Date().getFullYear(),
        result,
        openingEco,
        pgn,
        notes,
        featured,
        accessTier,
      });
      setTitle('');
      setWhitePlayer('');
      setBlackPlayer('');
      setPgn('');
      setNotes('');
      setShowCreate(false);
      onNotify('Added PGN game to library.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save game.');
    }
  };

  const handleToggleFeatured = async (g: GameRow) => {
    try {
      await academyApi.adminUpdateGame(g.id, { featured: g.featured !== 1 });
      onNotify(g.featured === 1 ? 'Removed from featured.' : 'Featured in game library.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleTier = async (g: GameRow) => {
    const nextTier = g.access_tier === 'premium' ? 'free' : 'premium';
    try {
      await academyApi.adminUpdateGame(g.id, { accessTier: nextTier });
      onNotify(`Access set to ${nextTier}.`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await academyApi.adminDeleteGame(id);
      setConfirmDeleteId(null);
      if (selected?.id === id) setSelected(null);
      onNotify('Game removed.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Game Library &amp; PGN Archive</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Curate annotated classic games, manage free vs. premium access, and feature masterworks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827]"
        >
          {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showCreate ? 'Cancel' : 'Add PGN Game'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Game title"
              className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <select
              value={accessTier}
              onChange={(e) => setAccessTier(e.target.value as 'free' | 'premium')}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              <option value="free">Free</option>
              <option value="premium">Premium</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              required
              value={whitePlayer}
              onChange={(e) => setWhitePlayer(e.target.value)}
              placeholder="White player"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <input
              required
              value={blackPlayer}
              onChange={(e) => setBlackPlayer(e.target.value)}
              placeholder="Black player"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <input
              value={openingEco}
              onChange={(e) => setOpeningEco(e.target.value)}
              placeholder="ECO (e.g. C41)"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="Year"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <input
                value={result}
                onChange={(e) => setResult(e.target.value)}
                placeholder="1-0"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </div>
          </div>
          <input
            value={event}
            onChange={(e) => setEvent(e.target.value)}
            placeholder="Event / Tournament name"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <textarea
            required
            rows={3}
            value={pgn}
            onChange={(e) => setPgn(e.target.value)}
            placeholder="1. e4 e5 2. Nf3 d6 3. d4 Bg4..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Instructional commentary / notes"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#AAB7C9] cursor-pointer">
              <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
              Feature this game
            </label>
            <button type="submit" className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]">
              Save Game
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white lg:col-span-2 dark:border-slate-700/60 dark:bg-[#182235]">
          {loading ? (
            <p className="p-6 text-xs text-slate-500">Loading games...</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Game</th>
                  <th className="px-3 py-3 font-semibold">ECO</th>
                  <th className="px-3 py-3 font-semibold">Access</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {games.map((g) => (
                  <tr
                    key={g.id}
                    onClick={() => setSelected(g)}
                    className={`cursor-pointer transition hover:bg-slate-50 dark:hover:bg-[#202D42]/60 ${
                      selected?.id === g.id ? 'bg-amber-50/70 dark:bg-[#202D42]' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleFeatured(g);
                          }}
                          aria-label="Toggle featured"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              g.featured === 1 ? 'fill-[#E5B85C] text-[#E5B85C]' : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{g.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                            {g.white_player} vs {g.black_player} ({g.year}) · {g.result}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-600 dark:text-[#AAB7C9]">{g.opening_eco || '—'}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleTier(g);
                        }}
                        className={`text-[11px] font-semibold capitalize ${
                          g.access_tier === 'premium' ? 'text-amber-600 dark:text-[#E5B85C]' : 'text-emerald-600 dark:text-[#22C55E]'
                        }`}
                      >
                        {g.access_tier}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      {confirmDeleteId === g.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(g.id)}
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
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(g.id)}
                          className="rounded-lg p-1 text-slate-400 hover:text-red-500"
                          aria-label="Delete game"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
          {selected ? (
            <>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{selected.title}</h3>
                <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                  {selected.white_player} vs {selected.black_player} · {selected.event} ({selected.year})
                </p>
              </div>
              <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:bg-[#101827] dark:text-[#AAB7C9]">
                {selected.pgn}
              </pre>
              {selected.notes && (
                <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">{selected.notes}</p>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-500">Select a game to preview its PGN and commentary.</p>
          )}
        </div>
      </div>
    </div>
  );
};
