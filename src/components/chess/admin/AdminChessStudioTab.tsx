import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  Grid,
  Plus,
  RotateCcw,
  Save,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { academyApi, getAcademyToken } from '../../../lib/api.ts';
import { ChessPieceIcon } from '../../../chess/pieces.tsx';
import { InteractiveLessonBoard, type BoardPieceMap } from '../InteractiveLessonBoard.tsx';
import type { BoardPreferences } from '../../../chess/types.ts';
import type { PieceType } from '../../../chess/beginnerCurriculum.ts';

interface AdminChessStudioTabProps {
  preferences: BoardPreferences;
  onNotify: (msg: string) => void;
  onSendFenToLesson?: (fen: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function boardMapToFen(map: BoardPieceMap, turn: 'w' | 'b', castling: string): string {
  const rows: string[] = [];
  for (const r of RANKS) {
    let empty = 0;
    let rowStr = '';
    for (const f of FILES) {
      const p = map[`${f}${r}`];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  return `${rows.join('/')} ${turn} ${castling || '-'} - 0 1`;
}

function fenToMap(fen: string): BoardPieceMap {
  try {
    const chess = new Chess(fen);
    const out: BoardPieceMap = {};
    chess.board().forEach((row, r) =>
      row.forEach((sq, f) => {
        if (sq) out[`${FILES[f]}${8 - r}`] = { type: sq.type as PieceType, color: sq.color };
      })
    );
    return out;
  } catch {
    return {};
  }
}

export const AdminChessStudioTab: React.FC<AdminChessStudioTabProps> = ({
  preferences,
  onNotify,
  onSendFenToLesson,
}) => {
  const [sub, setSub] = useState<'editor' | 'positions' | 'pgn' | 'trainers' | 'blindfold'>('editor');

  // Chessboard Editor state
  const [editorPieces, setEditorPieces] = useState<BoardPieceMap>(() => fenToMap(START_FEN));
  const [editorTurn, setEditorTurn] = useState<'w' | 'b'>('w');
  const [editorCastling, setEditorCastling] = useState('KQkq');
  const [brush, setBrush] = useState<{ type: PieceType; color: 'w' | 'b' } | 'erase'>({ type: 'p', color: 'w' });
  const [posTitle, setPosTitle] = useState('');
  const [posCategory, setPosCategory] = useState('Tactics');
  const editorFen = boardMapToFen(editorPieces, editorTurn, editorCastling);

  // Position Library state
  const [positions, setPositions] = useState<{ id: string; title: string; category: string; fen: string; notes: string }[]>([]);
  const [posSearch, setPosSearch] = useState('');
  const [importText, setImportText] = useState('');
  const [selectedPos, setSelectedPos] = useState<{ id: string; title: string; fen: string } | null>(null);

  // PGN Editor state
  const [pgnText, setPgnText] = useState('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d3 d6');
  const [pgnResult, setPgnResult] = useState<{ valid: boolean; error?: string; moves: string[]; positions: string[] } | null>(null);
  const [pgnIdx, setPgnIdx] = useState(0);
  const [pgnTitle, setPgnTitle] = useState('Annotated Study Game');

  // Trainers state
  const [trainers, setTrainers] = useState<{ id: string; trainer_type: string; title: string; difficulty: string; fen: string; solution_moves_json: string; blunder_san: string; mate_in: number | null; hint: string }[]>([]);
  const [txType, setTxType] = useState<'opening' | 'endgame' | 'checkmate' | 'blunder' | 'strategy'>('checkmate');
  const [txTitle, setTxTitle] = useState('');
  const [txDiff, setTxDiff] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [txFen, setTxFen] = useState('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1');
  const [txMoves, setTxMoves] = useState('Re8#');
  const [txHint, setTxHint] = useState('');
  const [txExp, setTxExp] = useState('');

  // Blindfold Studio state
  const [blindFen, setBlindFen] = useState('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3');
  const [blindHide, setBlindHide] = useState(true);
  const [blindMoveInput, setBlindMoveInput] = useState('');
  const [blindFeedback, setBlindFeedback] = useState<string | null>(null);

  const loadPositions = async () => {
    const r = await academyApi.adminPositions();
    setPositions(r.positions as unknown as typeof positions);
  };

  const loadTrainers = async () => {
    const r = await academyApi.adminTrainerExercises();
    setTrainers(r.exercises as unknown as typeof trainers);
  };

  useEffect(() => {
    if (sub === 'positions') void loadPositions();
    if (sub === 'trainers') void loadTrainers();
  }, [sub]);

  const handleEditorSquare = (sq: string) => {
    setEditorPieces((prev) => {
      const next = { ...prev };
      if (brush === 'erase') {
        delete next[sq];
      } else {
        next[sq] = { ...brush };
      }
      return next;
    });
  };

  const isEditorFenValid = (() => {
    try {
      const c = new Chess(editorFen);
      const b = c.board().flat();
      return b.filter((x) => x?.type === 'k' && x.color === 'w').length === 1 &&
        b.filter((x) => x?.type === 'k' && x.color === 'b').length === 1;
    } catch {
      return false;
    }
  })();

  const downloadPositions = async (format: 'json' | 'fen') => {
    const res = await fetch(`/api/admin/studio/positions/export?format=${format}`, {
      headers: { Authorization: `Bearer ${getAcademyToken() || ''}` },
    });
    if (!res.ok) return onNotify('Export failed.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambit-positions.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visiblePositions = posSearch.trim()
    ? positions.filter((p) => p.title.toLowerCase().includes(posSearch.toLowerCase()) || p.category.toLowerCase().includes(posSearch.toLowerCase()))
    : positions;

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {[
          { id: 'editor', label: 'Board Editor', icon: Grid },
          { id: 'positions', label: 'Position & FEN Library', icon: FolderOpen },
          { id: 'pgn', label: 'PGN Editor', icon: FileCode2 },
          { id: 'trainers', label: 'Trainer Suite Builder', icon: Target },
          { id: 'blindfold', label: 'Blindfold Studio', icon: EyeOff },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSub(id as typeof sub)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              sub === id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* CHESSBOARD EDITOR */}
      {sub === 'editor' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-700/60 dark:bg-[#182235]">
            <div className="mx-auto max-w-[400px]">
              <InteractiveLessonBoard
                pieces={editorPieces}
                preferences={preferences}
                interactive
                onSquareClick={handleEditorSquare}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
              <button type="button" onClick={() => setEditorPieces(fenToMap(START_FEN))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold dark:border-slate-700">
                <RotateCcw className="h-3.5 w-3.5" /> Reset Start
              </button>
              <button type="button" onClick={() => setEditorPieces({})} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold dark:border-slate-700">
                Clear Board
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(editorFen);
                  onNotify('Copied FEN to clipboard.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold dark:border-slate-700"
              >
                <Copy className="h-3.5 w-3.5" /> Copy FEN
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-6 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Piece Palette</h3>
            {(['w', 'b'] as const).map((color) => (
              <div key={color} className="flex flex-wrap items-center gap-1.5">
                <span className="w-12 text-xs font-semibold text-slate-500">{color === 'w' ? 'White' : 'Black'}</span>
                {(['k', 'q', 'r', 'b', 'n', 'p'] as PieceType[]).map((type) => {
                  const active = brush !== 'erase' && brush.type === type && brush.color === color;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setBrush({ type, color })}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border p-1 transition ${
                        active ? 'border-[#E5B85C] bg-[#E5B85C]/20' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <ChessPieceIcon type={type} color={color} style={preferences.pieceStyle} />
                    </button>
                  );
                })}
              </div>
            ))}
            <button
              type="button"
              onClick={() => setBrush('erase')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                brush === 'erase' ? 'border-red-500 bg-red-500/15 text-red-600' : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" /> Erase Square
            </button>

            <div className="grid grid-cols-2 gap-3 text-xs pt-2">
              <label className="space-y-1">
                <span className="text-slate-500">Side to Move</span>
                <select value={editorTurn} onChange={(e) => setEditorTurn(e.target.value as 'w' | 'b')} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]">
                  <option value="w">White to move</option>
                  <option value="b">Black to move</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Castling Rights</span>
                <input value={editorCastling} onChange={(e) => setEditorCastling(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-[#101827]" />
              </label>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 space-y-1 dark:bg-[#101827]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-500">Live FEN Output</span>
                <span className={`font-semibold ${isEditorFenValid ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-500'}`}>
                  {isEditorFenValid ? 'Valid Position' : 'Needs 1 White & 1 Black King'}
                </span>
              </div>
              <p className="font-mono text-xs break-all text-slate-800 dark:text-[#F8FAFC]">{editorFen}</p>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <input value={posTitle} onChange={(e) => setPosTitle(e.target.value)} placeholder="Position title" className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]" />
                <input value={posCategory} onChange={(e) => setPosCategory(e.target.value)} placeholder="Category" className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]" />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isEditorFenValid || !posTitle.trim()}
                  onClick={async () => {
                    try {
                      await academyApi.adminCreatePosition({ title: posTitle.trim(), category: posCategory, fen: editorFen });
                      setPosTitle('');
                      onNotify('Saved to Position Library.');
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Save failed.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 font-semibold text-[#101827] disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" /> Save to Library
                </button>
                {onSendFenToLesson && (
                  <button
                    type="button"
                    disabled={!isEditorFenValid}
                    onClick={() => onSendFenToLesson(editorFen)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold hover:border-[#E5B85C] disabled:opacity-40 dark:border-slate-700"
                  >
                    Use in Lesson Builder
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POSITION LIBRARY & FEN MANAGER */}
      {sub === 'positions' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input value={posSearch} onChange={(e) => setPosSearch(e.target.value)} placeholder="Search saved positions..." className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#182235]" />
              <div className="flex items-center gap-1.5 text-xs">
                <button type="button" onClick={() => void downloadPositions('fen')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-semibold dark:border-slate-700 dark:bg-[#182235]">
                  <Download className="h-3.5 w-3.5" /> .fen
                </button>
                <button type="button" onClick={() => void downloadPositions('json')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-semibold dark:border-slate-700 dark:bg-[#182235]">
                  <Download className="h-3.5 w-3.5" /> JSON
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-700/60 dark:bg-[#182235] dark:divide-slate-800">
              {visiblePositions.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedPos(p)}
                  className="flex cursor-pointer items-center justify-between gap-3 p-3.5 text-xs hover:bg-slate-50 dark:hover:bg-[#202D42]/60"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">{p.title} <span className="ml-1 font-normal text-slate-400">· {p.category}</span></p>
                    <p className="truncate font-mono text-[11px] text-slate-500">{p.fen}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onSendFenToLesson && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSendFenToLesson(p.fen);
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:border-[#E5B85C] dark:border-slate-700"
                      >
                        Build Lesson
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        await academyApi.adminDeletePosition(p.id);
                        await loadPositions();
                        onNotify('Position deleted.');
                      }}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
              <p className="font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5 text-[#E5B85C]" /> Bulk Import FENs
              </p>
              <textarea
                rows={3}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="One per line: FEN | Optional Title"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-[#101827]"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await academyApi.adminImportPositions(importText, 'Imported');
                  setImportText('');
                  await loadPositions();
                  onNotify(`Imported ${res.imported} valid position(s)${res.rejected.length ? `, rejected ${res.rejected.length} invalid.` : '.'}`);
                }}
                className="rounded-xl bg-[#E5B85C] px-3.5 py-1.5 font-semibold text-[#101827]"
              >
                Import Valid Positions
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{selectedPos?.title || 'Position Preview'}</h3>
            <div className="mx-auto max-w-[260px]">
              <InteractiveLessonBoard pieces={fenToMap(selectedPos?.fen || START_FEN)} preferences={preferences} interactive={false} />
            </div>
            {selectedPos && (
              <p className="font-mono text-[11px] break-all text-slate-500">{selectedPos.fen}</p>
            )}
          </div>
        </div>
      )}

      {/* PGN EDITOR & REPLAY */}
      {sub === 'pgn' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">PGN Editor &amp; Legality Validator</h3>
            <input value={pgnTitle} onChange={(e) => setPgnTitle(e.target.value)} placeholder="Game title" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
            <textarea
              rows={7}
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
              placeholder="Paste or type PGN moves..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#101827]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const res = await academyApi.adminValidatePgn(pgnText);
                  setPgnResult(res);
                  setPgnIdx(0);
                  onNotify(res.valid ? `Verified ${res.moves.length} legal moves.` : res.error || 'Invalid PGN.');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Validate &amp; Replay PGN
              </button>
              <button
                type="button"
                disabled={!pgnResult?.valid}
                onClick={async () => {
                  await academyApi.adminCreateGame({
                    title: pgnTitle || 'Study Game',
                    whitePlayer: 'White',
                    blackPlayer: 'Black',
                    pgn: pgnText,
                    accessTier: 'free',
                  });
                  onNotify('Saved annotated PGN to Game Library.');
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold disabled:opacity-40 dark:border-slate-700"
              >
                Save to Game Library
              </button>
            </div>
            {pgnResult && !pgnResult.valid && (
              <p className="text-xs font-semibold text-red-500">{pgnResult.error}</p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
            <div className="mx-auto max-w-[300px]">
              <InteractiveLessonBoard
                pieces={fenToMap(pgnResult?.positions?.[pgnIdx] || START_FEN)}
                preferences={preferences}
                interactive={false}
              />
            </div>
            {pgnResult?.valid && (
              <div className="flex items-center justify-center gap-3 text-xs">
                <button type="button" disabled={pgnIdx <= 0} onClick={() => setPgnIdx((i) => Math.max(0, i - 1))} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-mono font-semibold tabular-nums">
                  {pgnIdx} / {pgnResult.moves.length} {pgnIdx > 0 ? `(${pgnResult.moves[pgnIdx - 1]})` : ''}
                </span>
                <button type="button" disabled={pgnIdx >= pgnResult.moves.length} onClick={() => setPgnIdx((i) => Math.min(pgnResult.moves.length, i + 1))} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TRAINER SUITE BUILDER */}
      {sub === 'trainers' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await academyApi.adminCreateTrainerExercise({
                  trainerType: txType,
                  title: txTitle,
                  difficulty: txDiff,
                  fen: txFen,
                  solutionMoves: txMoves.split(/[\s,]+/).filter(Boolean),
                  mateIn: txType === 'checkmate' ? 1 : null,
                  hint: txHint,
                  explanation: txExp,
                  published: true,
                });
                setTxTitle('');
                await loadTrainers();
                onNotify('Engine-verified trainer exercise added!');
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Validation failed.');
              }
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Create Opening / Endgame / Checkmate / Blunder / Strategy Exercise</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <select value={txType} onChange={(e) => setTxType(e.target.value as typeof txType)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]">
                <option value="opening">Opening Trainer</option>
                <option value="endgame">King &amp; Pawn Endgame</option>
                <option value="checkmate">Checkmate (M1–M3)</option>
                <option value="blunder">Blunder Trainer</option>
                <option value="strategy">Strategy Trainer</option>
              </select>
              <input required value={txTitle} onChange={(e) => setTxTitle(e.target.value)} placeholder="Exercise title" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
              <select value={txDiff} onChange={(e) => setTxDiff(e.target.value as typeof txDiff)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]">
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required value={txFen} onChange={(e) => setTxFen(e.target.value)} placeholder="FEN position" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827]" />
              <input required value={txMoves} onChange={(e) => setTxMoves(e.target.value)} placeholder="Solution SAN moves (e.g. Re8#)" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827]" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={txHint} onChange={(e) => setTxHint(e.target.value)} placeholder="Optional hint" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
              <input value={txExp} onChange={(e) => setTxExp(e.target.value)} placeholder="Explanation" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]">
              <Plus className="h-3.5 w-3.5" /> Validate &amp; Add Exercise
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {trainers.map((t) => (
              <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1.5 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-[#E5B85C]">
                      {t.trainer_type}{t.mate_in ? ` · M${t.mate_in}` : ''}
                    </p>
                    <h4 className="font-bold text-slate-900 dark:text-[#F8FAFC]">{t.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await academyApi.adminDeleteTrainerExercise(t.id);
                      await loadTrainers();
                      onNotify('Deleted exercise.');
                    }}
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="font-mono text-[11px] text-emerald-600 dark:text-[#22C55E]">
                  Solution: {(JSON.parse(t.solution_moves_json) as string[]).join(' ')}
                </p>
                <p className="text-[11px] text-slate-500">{t.hint}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BLINDFOLD VISUALIZATION STUDIO */}
      {sub === 'blindfold' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Blindfold Visualization Practice</h3>
              <button
                type="button"
                onClick={() => setBlindHide((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                {blindHide ? <><Eye className="h-3.5 w-3.5" /> Peek Pieces</> : <><EyeOff className="h-3.5 w-3.5" /> Hide Pieces</>}
              </button>
            </div>
            <div className="mx-auto max-w-[320px]">
              <InteractiveLessonBoard
                pieces={blindHide ? {} : fenToMap(blindFen)}
                preferences={preferences}
                interactive={false}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">Position Coordinates (FEN)</p>
            <input value={blindFen} onChange={(e) => setBlindFen(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-[#101827]" />
            <p className="text-slate-600 dark:text-[#AAB7C9]">
              Visualize the pieces in your mind from the FEN, then enter a legal move in standard algebraic notation (SAN) to verify it.
            </p>
            <div className="flex gap-2">
              <input
                value={blindMoveInput}
                onChange={(e) => setBlindMoveInput(e.target.value)}
                placeholder="e.g. Nf6 or Bc5"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827]"
              />
              <button
                type="button"
                onClick={() => {
                  try {
                    const c = new Chess(blindFen);
                    const m = c.move(blindMoveInput.trim());
                    if (m) {
                      setBlindFen(c.fen());
                      setBlindFeedback(`Legal! Played ${m.san} (${m.from} → ${m.to}).`);
                      setBlindMoveInput('');
                    } else {
                      setBlindFeedback('Illegal move in this position.');
                    }
                  } catch {
                    setBlindFeedback('Illegal move or notation error.');
                  }
                }}
                className="rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
              >
                Check Move
              </button>
            </div>
            {blindFeedback && (
              <p className="rounded-xl bg-slate-50 p-3 font-semibold text-amber-700 dark:bg-[#101827] dark:text-[#E5B85C]">
                {blindFeedback}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
