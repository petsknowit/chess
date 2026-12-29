import React, { useMemo } from 'react';
import { Chess } from 'chess.js';
import { ChessPieceIcon } from '../../chess/pieces.tsx';
import { resolveBoardTheme } from '../../chess/appearanceThemes.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import type { AppearanceMode, BoardThemeId, ColorSide, PieceStyleId } from '../../chess/types.ts';

interface MiniChessPreviewProps {
  fen?: string;
  moves?: string[];
  orientation?: ColorSide;
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
  forceMode?: AppearanceMode;
  className?: string;
}

export const MiniChessPreview: React.FC<MiniChessPreviewProps> = ({
  fen,
  moves,
  orientation = 'w',
  boardTheme,
  pieceStyle,
  forceMode,
  className = 'w-28 h-28',
}) => {
  const { config, appearanceMode, activeBoardTheme, activePieceStyle } = useAppearance();

  const effectiveMode: AppearanceMode = forceMode || appearanceMode;
  const theme = boardTheme
    ? resolveBoardTheme(boardTheme, effectiveMode, config)
    : effectiveMode === appearanceMode
      ? activeBoardTheme
      : resolveBoardTheme(undefined, effectiveMode, config);

  const effectivePieceStyle: PieceStyleId =
    pieceStyle || (effectiveMode === 'cartoon' ? 'cartoon' : activePieceStyle);

  const board = useMemo(() => {
    const game = new Chess();
    if (fen) {
      try {
        game.load(fen);
      } catch {
        // fallback to start position
      }
    } else if (moves && moves.length > 0) {
      for (const san of moves) {
        try {
          game.move(san);
        } catch {
          break;
        }
      }
    }
    return game.board();
  }, [fen, moves]);

  const rows = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const cols = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const isCartoon = effectiveMode === 'cartoon';

  return (
    <div
      className={`grid shrink-0 grid-cols-8 grid-rows-8 overflow-hidden shadow-sm ${
        isCartoon ? 'rounded-xl border-2 p-[2px] gap-[1px]' : 'rounded-lg border'
      } ${className}`}
      style={{
        borderColor: theme.border,
        backgroundColor: isCartoon ? theme.border : undefined,
      }}
      aria-label="Chessboard position preview"
    >
      {rows.map((r) =>
        cols.map((c) => {
          const piece = board[r][c];
          const isLight = (r + c) % 2 === 0;
          const customArt =
            isCartoon && piece ? config.customPieceArt?.[`${piece.color}${piece.type}`] || null : null;
          return (
            <div
              key={`${r}-${c}`}
              className={`flex h-full w-full items-center justify-center ${isCartoon ? 'rounded-[3px]' : ''}`}
              style={{ backgroundColor: isLight ? theme.light : theme.dark }}
            >
              {piece ? (
                <div className={isCartoon ? 'h-[92%] w-[92%]' : 'h-[86%] w-[86%]'}>
                  <ChessPieceIcon
                    type={piece.type}
                    color={piece.color}
                    style={effectivePieceStyle}
                    customArtUrl={customArt}
                  />
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
};
