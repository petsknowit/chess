import React, { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { getOpeningBreakdown } from '../../chess/openingBreakdowns.ts';
import { buildOpeningPgn, buildStudySheetText, downloadTextFile } from '../../lib/repertoireExport.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface RepertoireExportPanelProps {
  user: AcademyUser;
  openings: Opening[];
}

export const RepertoireExportPanel: React.FC<RepertoireExportPanelProps> = ({ user, openings }) => {
  const [selectedId, setSelectedId] = useState<string>(openings[0]?.id || 'italian_game');
  const [status, setStatus] = useState<string | null>(null);

  const selectedOpening = useMemo(
    () => openings.find((o) => o.id === selectedId) || openings[0] || null,
    [openings, selectedId]
  );

  const savedRepertoire = useMemo(() => {
    const ids = new Set([...(user.favorites || []), ...(user.repertoireIds || [])]);
    return openings.filter((o) => ids.has(o.id));
  }, [openings, user.favorites, user.repertoireIds]);

  const handleDownloadOpeningPgn = () => {
    if (!selectedOpening) return;
    const pgn = buildOpeningPgn(selectedOpening, getOpeningBreakdown(selectedOpening.id));
    downloadTextFile(`${selectedOpening.id}.pgn`, pgn, 'application/x-chess-pgn;charset=utf-8');
    setStatus(`Downloaded ${selectedOpening.name} PGN file.`);
  };

  const handleDownloadOpeningSheet = () => {
    if (!selectedOpening) return;
    const sheet = buildStudySheetText(selectedOpening, getOpeningBreakdown(selectedOpening.id));
    downloadTextFile(`${selectedOpening.id}-study-sheet.txt`, sheet);
    setStatus(`Downloaded printable study sheet for ${selectedOpening.name}.`);
  };

  const handleDownloadFullPack = (kind: 'pgn' | 'sheet') => {
    const list = savedRepertoire.length > 0 ? savedRepertoire : openings.slice(0, 5);
    if (kind === 'pgn') {
      const bundle = list.map((op) => buildOpeningPgn(op, getOpeningBreakdown(op.id))).join('\n\n');
      downloadTextFile('gambit-academy-repertoire.pgn', bundle, 'application/x-chess-pgn;charset=utf-8');
      setStatus(`Exported ${list.length} openings into gambit-academy-repertoire.pgn.`);
    } else {
      const bundle = list
        .map((op) => buildStudySheetText(op, getOpeningBreakdown(op.id)))
        .join('\n\n----------------------------------------\n\n');
      downloadTextFile('gambit-academy-study-pack.txt', bundle);
      setStatus(`Exported ${list.length} study sheets into gambit-academy-study-pack.txt.`);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#202D42]">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
            Printable Study Sheets &amp; PGN Export
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">
            Download clean PGN files ready for ChessBase/Lichess or printable strategy sheets containing plans, pawn breaks, mistakes, and key variations.
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-600 dark:text-[#AAB7C9]">
            Single Opening Export
          </label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            {openings.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name} ({op.eco} · {op.side})
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadOpeningPgn}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:bg-[#f0c975]"
            >
              <Download className="h-3.5 w-3.5" /> Export PGN
            </button>
            <button
              type="button"
              onClick={handleDownloadOpeningSheet}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-600 dark:text-[#F8FAFC]"
            >
              <FileText className="h-3.5 w-3.5 text-[#E5B85C]" /> Download Study Sheet
            </button>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Full Repertoire Bundle ({savedRepertoire.length > 0 ? `${savedRepertoire.length} saved` : 'Top 5 starters'})
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
            Bundles your favorited and repertoire openings into one offline file.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleDownloadFullPack('pgn')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:bg-[#f0c975]"
            >
              <Download className="h-3.5 w-3.5" /> Export Repertoire PGN Pack
            </button>
            <button
              type="button"
              onClick={() => handleDownloadFullPack('sheet')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-600 dark:text-[#F8FAFC]"
            >
              <FileText className="h-3.5 w-3.5 text-[#E5B85C]" /> Export All Study Sheets
            </button>
          </div>
        </div>

        {status && (
          <p className="rounded-lg border border-[#22C55E]/35 bg-[#22C55E]/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-[#22C55E]">
            {status}
          </p>
        )}
      </div>
    </div>
  );
};
