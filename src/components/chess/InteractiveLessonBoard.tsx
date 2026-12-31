import React, { useState } from 'react';
import { ChessPieceIcon } from '../../chess/pieces.tsx';
import { type BoardArrow, type BoardPreferences } from '../../chess/types.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import type { PieceType } from '../../chess/beginnerCurriculum.ts';

export type BoardPieceMap = Record<string, { type: PieceType; color: 'w' | 'b' }>;

interface InteractiveLessonBoardProps {
  pieces: BoardPieceMap;
  preferences: BoardPreferences;
  highlightSquares?: string[];
  legalTargets?: string[];
  dangerSquares?: string[];
  successSquares?: string[];
  arrows?: BoardArrow[];
  selectedSquare?: string | null;
  lastMove?: { from: string; to: string } | null;
  interactive?: boolean;
  onSquareClick?: (sq: string) => void;
  onPieceMove?: (from: string, to: string) => void;
  showCoords?: boolean;
  orientation?: 'w' | 'b';
  className?: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function sqCenter(sq: string, orientation: 'w' | 'b' = 'w'): { x: number; y: number } {
  const files = orientation === 'b' ? [...FILES].reverse() : FILES;
  const ranks = orientation === 'b' ? [...RANKS].reverse() : RANKS;
  const f = files.indexOf(sq[0]);
  const r = ranks.indexOf(sq[1]);
  return { x: (f + 0.5) * 12.5, y: (r + 0.5) * 12.5 };
}

export const InteractiveLessonBoard: React.FC<InteractiveLessonBoardProps> = ({
  pieces,
  preferences,
  highlightSquares = [],
  legalTargets = [],
  dangerSquares = [],
  successSquares = [],
  arrows = [],
  selectedSquare = null,
  lastMove = null,
  interactive = true,
  onSquareClick,
  onPieceMove,
  showCoords = true,
  orientation = 'w',
  className = '',
}) => {
  const [internalSelected, setInternalSelected] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const orderedFiles = orientation === 'b' ? [...FILES].reverse() : FILES;
  const orderedRanks = orientation === 'b' ? [...RANKS].reverse() : RANKS;

  const { appearanceMode, activeBoardTheme, activePieceStyle, getCustomPieceArt } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const theme = activeBoardTheme;
  const activeSelected = selectedSquare !== null ? selectedSquare : internalSelected;

  const hlSet = new Set(highlightSquares);
  const legalSet = new Set(legalTargets);
  const dangerSet = new Set(dangerSquares);
  const successSet = new Set(successSquares);

  const handleClick = (sq: string) => {
    if (!interactive) return;

    if (onPieceMove) {
      if (activeSelected && activeSelected !== sq && pieces[activeSelected]) {
        // Attempt move from selected piece
        onPieceMove(activeSelected, sq);
        setInternalSelected(null);
        return;
      }
      if (pieces[sq] && (legalSet.size === 0 || !legalSet.has(sq))) {
        setInternalSelected((prev) => (prev === sq ? null : sq));
        onSquareClick?.(sq);
        return;
      }
    }

    onSquareClick?.(sq);
  };

  return (
    <div
      className={`relative aspect-square w-full max-w-full overflow-hidden select-none touch-manipulation ${
        isCartoon
          ? 'rounded-2xl border-[3px] p-1.5 shadow-[0_12px_32px_-8px_rgba(79,70,229,0.4)]'
          : 'rounded-xl border-2 shadow-xl'
      } ${className}`}
      style={{
        borderColor: theme.border,
        background: isCartoon && theme.gradient ? theme.gradient : undefined,
      }}
    >
      <div
        className={`grid h-full w-full grid-cols-8 grid-rows-8 ${
          isCartoon ? 'gap-[2px] rounded-xl' : ''
        }`}
      >
        {orderedRanks.map((rank, rIdx) =>
          orderedFiles.map((file, fIdx) => {
            const sq = `${file}${rank}`;
            const isLight = (rIdx + fIdx) % 2 === 0;
            const piece = pieces[sq];
            const isSelected = activeSelected === sq;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isLegal = legalSet.has(sq);
            const isDanger = dangerSet.has(sq);
            const isSuccess = successSet.has(sq);
            const isHl = hlSet.has(sq);

            return (
              <div
                key={sq}
                role={interactive ? 'button' : undefined}
                tabIndex={interactive ? 0 : undefined}
                aria-label={`${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                onClick={() => handleClick(sq)}
                onKeyDown={(e) => {
                  if (interactive && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    handleClick(sq);
                  }
                }}
                onDragOver={(e) => {
                  if (interactive && onPieceMove && dragFrom) {
                    e.preventDefault();
                    setDragOver(sq);
                  }
                }}
                onDragLeave={() => {
                  if (dragOver === sq) setDragOver(null);
                }}
                onDrop={(e) => {
                  if (!interactive || !onPieceMove || !dragFrom) return;
                  e.preventDefault();
                  if (dragFrom !== sq) onPieceMove(dragFrom, sq);
                  setDragFrom(null);
                  setDragOver(null);
                  setInternalSelected(null);
                }}
                className={`relative flex touch-manipulation items-center justify-center transition-colors ${
                  isCartoon ? 'rounded-[4px] sm:rounded-[6px]' : ''
                } ${interactive ? 'cursor-pointer' : ''}`}
                style={{
                  backgroundColor: isLight ? theme.light : theme.dark,
                  boxShadow:
                    dragOver === sq
                      ? 'inset 0 0 0 3px #E5B85C'
                      : isSelected
                        ? 'inset 0 0 0 3px #E5B85C'
                        : undefined,
                }}
              >
                {isLast && (
                  <div className="pointer-events-none absolute inset-0 bg-[#E5B85C]/30" />
                )}
                {isHl && (
                  <div className="pointer-events-none absolute inset-0 bg-[#E5B85C]/35" />
                )}
                {isSuccess && (
                  <div className="pointer-events-none absolute inset-0 bg-[#22C55E]/40" />
                )}
                {isDanger && (
                  <div className="pointer-events-none absolute inset-0 bg-[#EF4444]/45" />
                )}

                {showCoords && fIdx === 0 && (
                  <span
                    className="pointer-events-none absolute top-0.5 left-1 text-[9px] font-bold opacity-80"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {rank}
                  </span>
                )}
                {showCoords && rIdx === 7 && (
                  <span
                    className="pointer-events-none absolute right-1 bottom-0.5 text-[9px] font-bold opacity-80"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {file}
                  </span>
                )}

                {isLegal && !piece && (
                  <span className="pointer-events-none h-3 w-3 rounded-full bg-[#22C55E]/80 shadow-xs ring-2 ring-white/40" />
                )}
                {isLegal && piece && (
                  <span className="pointer-events-none absolute inset-1 rounded-full border-[3.5px] border-[#EF4444]/90" />
                )}

                {piece && (
                  <div
                    draggable={Boolean(interactive && onPieceMove)}
                    onDragStart={() => {
                      if (!interactive || !onPieceMove) return;
                      setDragFrom(sq);
                      setInternalSelected(sq);
                    }}
                    onDragEnd={() => {
                      setDragFrom(null);
                      setDragOver(null);
                    }}
                    className="relative z-10 h-[82%] w-[82%] transition-transform duration-150 hover:scale-105"
                  >
                    <ChessPieceIcon
                      type={piece.type}
                      color={piece.color}
                      style={activePieceStyle}
                      customArtUrl={getCustomPieceArt(piece.color, piece.type)}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {arrows.length > 0 && (
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        >
          <defs>
            {arrows.map((a, idx) => {
              const color = a.color || '#E5B85C';
              return (
                <marker
                  key={`m-${idx}`}
                  id={`lesson-arrow-${idx}`}
                  markerWidth="4"
                  markerHeight="4"
                  refX="2.4"
                  refY="2"
                  orient="auto"
                >
                  <polygon points="0 0, 4 2, 0 4" fill={color} />
                </marker>
              );
            })}
          </defs>
          {arrows.map((a, idx) => {
            const p1 = sqCenter(a.from, orientation);
            const p2 = sqCenter(a.to, orientation);
            const color = a.color || '#E5B85C';
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy) || 1;
            const endX = p2.x - (dx / len) * 2.2;
            const endY = p2.y - (dy / len) * 2.2;
            return (
              <line
                key={`l-${idx}`}
                x1={p1.x}
                y1={p1.y}
                x2={endX}
                y2={endY}
                stroke={color}
                strokeWidth="1.9"
                strokeLinecap="round"
                opacity="0.9"
                markerEnd={`url(#lesson-arrow-${idx})`}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
};
