import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Palette } from 'lucide-react';
import { ChessPieceIcon } from '../../chess/pieces.tsx';
import { analyzeBoardOverlays, CENTER_SQUARES } from '../../chess/ranks.ts';
import { computeThreatArrows } from '../../chess/trainingHelpers.ts';
import {
  applyMoveToLastMovedPieces,
  EMPTY_LAST_MOVED_PIECES,
  syncLastMovedWithPosition,
  type LastMovedPieces,
} from '../../chess/lastMovedPieces.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import type { BoardArrow, BoardPreferences, ColorSide } from '../../chess/types.ts';

interface ChessBoardProps {
  fen: string;
  orientation?: ColorSide;
  interactive?: boolean;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  onSquareSelect?: (square: string) => void;
  preferences: BoardPreferences;
  lastMove?: { from: string; to: string } | null;
  lastMovedPieces?: { w?: string | null; b?: string | null } | null;
  highlightSquares?: string[];
  recommendedArrows?: BoardArrow[];
  selectedHintSquare?: string | null;
  showThreats?: boolean;
  hidePieces?: 'none' | 'fade' | 'all';
  allowAnnotations?: boolean;
  showThemeShortcut?: boolean;
  className?: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareToPercent(sq: string, orientation: ColorSide): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return { x: (col + 0.5) * 12.5, y: (row + 0.5) * 12.5 };
}

function squareToCoords(sq: string, orientation: ColorSide): { col: number; row: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  return {
    col: orientation === 'w' ? fileIdx : 7 - fileIdx,
    row: orientation === 'w' ? rankIdx : 7 - rankIdx,
  };
}

function countPieces(chess: Chess): number {
  let n = 0;
  for (const row of chess.board()) {
    for (const cell of row) if (cell) n++;
  }
  return n;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'w',
  interactive = true,
  onMove,
  onSquareSelect,
  preferences,
  lastMove,
  lastMovedPieces,
  highlightSquares = [],
  recommendedArrows = [],
  selectedHintSquare,
  showThreats = false,
  hidePieces = 'none',
  allowAnnotations = true,
  showThemeShortcut = true,
  className = '',
}) => {
  const markerPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const {
    config: appearanceConfig,
    appearanceMode,
    activeBoardTheme: theme,
    activePieceStyle: pieceStyle,
    animationsEnabled,
    openThemeModal,
    getCustomPieceArt,
  } = useAppearance();

  const isCartoon = appearanceMode === 'cartoon';
  const fx = appearanceConfig.effects;

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [dragOver, setDragOver] = useState<Square | null>(null);
  const [promotionPending, setPromotionPending] = useState<{ from: Square; to: Square; color: ColorSide } | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userMarks, setUserMarks] = useState<Record<string, string>>({});
  const [captureBurstSq, setCaptureBurstSq] = useState<string | null>(null);
  const [slideAnim, setSlideAnim] = useState<{ to: string; dx: number; dy: number; key: number } | null>(null);
  const [trackedLastMoved, setTrackedLastMoved] = useState<LastMovedPieces>(EMPTY_LAST_MOVED_PIECES);
  const rightDragFromRef = useRef<Square | null>(null);
  const prevPieceCountRef = useRef<number | null>(null);
  const animSeqRef = useRef(0);
  const lastTrackedSignatureRef = useRef<string>('');

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Fallback tracking for single-board puzzles/trainers that only pass `lastMove` + `fen`
  useEffect(() => {
    if (lastMovedPieces !== undefined) return;
    const sig = `${fen}|${lastMove?.from || ''}|${lastMove?.to || ''}`;
    if (lastTrackedSignatureRef.current === sig) return;
    lastTrackedSignatureRef.current = sig;

    if (!lastMove?.from || !lastMove?.to) {
      setTrackedLastMoved(EMPTY_LAST_MOVED_PIECES);
      return;
    }

    const pieceAtTo = chess.get(lastMove.to as Square);
    setTrackedLastMoved((prev) => {
      if (!pieceAtTo) {
        return syncLastMovedWithPosition(chess, prev);
      }
      const next = applyMoveToLastMovedPieces(prev, {
        color: pieceAtTo.color,
        from: lastMove.from,
        to: lastMove.to,
      });
      return syncLastMovedWithPosition(chess, next);
    });
  }, [fen, lastMove?.from, lastMove?.to, lastMovedPieces, chess]);

  useEffect(() => {
    setUserArrows([]);
    setUserMarks({});
    setSelectedSquare(null);

    const piecesNow = countPieces(chess);
    const prevPieces = prevPieceCountRef.current;
    prevPieceCountRef.current = piecesNow;

    if (!animationsEnabled || !lastMove?.from || !lastMove?.to) {
      setCaptureBurstSq(null);
      setSlideAnim(null);
      return;
    }

    // Smooth compositor-only piece slide delta (from -> to)
    if (fx.moveSlide) {
      const fromC = squareToCoords(lastMove.from, orientation);
      const toC = squareToCoords(lastMove.to, orientation);
      const dx = (fromC.col - toC.col) * 100;
      const dy = (fromC.row - toC.row) * 100;
      if (dx !== 0 || dy !== 0) {
        animSeqRef.current += 1;
        setSlideAnim({ to: lastMove.to, dx, dy, key: animSeqRef.current });
      }
    }

    // Subtle capture pop ring when total pieces decreased
    if (fx.capturePop && prevPieces !== null && piecesNow < prevPieces) {
      setCaptureBurstSq(lastMove.to);
      const t = window.setTimeout(() => setCaptureBurstSq(null), 460);
      return () => window.clearTimeout(t);
    }
  }, [fen, lastMove?.from, lastMove?.to, orientation, animationsEnabled, fx.moveSlide, fx.capturePop, chess]);

  const overlays = useMemo(() => analyzeBoardOverlays(chess.fen()), [chess]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Set<Square>();
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    return new Set(moves.map((m) => m.to as Square));
  }, [chess, selectedSquare]);

  const isCheckmate = chess.isCheckmate();

  const kingInCheckSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === 'k' && p.color === turn) {
          return `${FILES[c]}${RANKS[r]}` as Square;
        }
      }
    }
    return null;
  }, [chess]);

  const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const tryMove = (from: Square, to: Square) => {
    if (!onMove || !interactive) return;
    const piece = chess.get(from);
    if (!piece) return;
    const moves = chess.moves({ square: from, verbose: true });
    const match = moves.find((m) => m.to === to);
    if (!match) return;
    if (match.promotion) {
      setPromotionPending({ from, to, color: piece.color });
      setSelectedSquare(null);
      return;
    }
    const ok = onMove(from, to);
    if (ok) {
      setSelectedSquare(null);
      setDragFrom(null);
      setDragOver(null);
    }
  };

  const handleSquareClick = (sq: Square) => {
    if (userArrows.length > 0 || Object.keys(userMarks).length > 0) {
      setUserArrows([]);
      setUserMarks({});
    }
    if (onSquareSelect) {
      onSquareSelect(sq);
    }
    if (!interactive) return;
    const piece = chess.get(sq);
    if (selectedSquare && legalTargets.has(sq)) {
      tryMove(selectedSquare, sq);
      return;
    }
    if (piece && piece.color === chess.turn()) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  };

  const getAnnotationColor = (e: React.MouseEvent): string => {
    if (e.shiftKey) return '#38BDF8';
    if (e.altKey) return '#EF4444';
    return '#22C55E';
  };

  const handleRightDown = (sq: Square, e: React.MouseEvent) => {
    if (!allowAnnotations || e.button !== 2) return;
    rightDragFromRef.current = sq;
  };

  const handleRightUp = (sq: Square, e: React.MouseEvent) => {
    if (!allowAnnotations || e.button !== 2) return;
    const start = rightDragFromRef.current;
    rightDragFromRef.current = null;
    if (!start) return;
    const color = getAnnotationColor(e);
    if (start === sq) {
      setUserMarks((prev) => {
        const next = { ...prev };
        if (next[sq] === color) delete next[sq];
        else next[sq] = color;
        return next;
      });
      return;
    }
    setUserArrows((prev) => {
      const idx = prev.findIndex((a) => a.from === start && a.to === sq);
      if (idx >= 0) return prev.filter((_, i) => i !== idx);
      return [...prev, { from: start, to: sq, color }];
    });
  };

  const activeTurn = chess.turn();
  const threatArrows = useMemo(() => (showThreats ? computeThreatArrows(fen, 3) : []), [showThreats, fen]);
  const combinedArrows = useMemo(() => {
    const out: (BoardArrow & { dashed?: boolean })[] = [];
    if (preferences.showRecommendedArrows && recommendedArrows.length > 0) {
      out.push(...recommendedArrows);
    }
    for (const ta of threatArrows) {
      out.push({ ...ta, dashed: true });
    }
    for (const ua of userArrows) {
      out.push(ua);
    }
    return out;
  }, [preferences.showRecommendedArrows, recommendedArrows, threatArrows, userArrows]);
  const showLastMovedPieces = preferences.showLastMovedPieces !== false;
  const resolvedLastMovedPieces = useMemo(() => {
    if (!showLastMovedPieces) return EMPTY_LAST_MOVED_PIECES;
    if (lastMovedPieces !== undefined) {
      return syncLastMovedWithPosition(chess, lastMovedPieces);
    }
    return syncLastMovedWithPosition(chess, trackedLastMoved);
  }, [showLastMovedPieces, lastMovedPieces, trackedLastMoved, chess]);

  const showArrows = combinedArrows.length > 0;
  const slideDurationMs = Math.max(110, Math.min(280, preferences.animationSpeedMs || 180));

  return (
    <div className={`relative mx-auto w-full max-w-full select-none touch-manipulation ${className}`}>
      <div
        className={`relative aspect-square w-full overflow-hidden transition-shadow duration-200 ${
          isCartoon ? 'rounded-2xl p-[4px] shadow-[0_14px_38px_-10px_rgba(30,27,75,0.42)]' : 'rounded-xl shadow-xl sm:shadow-2xl'
        }`}
        style={{
          border: `${isCartoon ? '4px' : '3px'} solid ${theme.border}`,
          background: isCartoon ? theme.gradient || theme.border : theme.border,
        }}
      >
        <div
          className={`grid h-full w-full grid-cols-8 grid-rows-8 ${
            isCartoon ? 'gap-[2px] rounded-xl' : ''
          }`}
        >
          {displayRanks.map((rank, rIdx) =>
            displayFiles.map((file, fIdx) => {
              const sq = `${file}${rank}` as Square;
              const isLight = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 0;
              const piece = chess.get(sq);
              const isSelected = selectedSquare === sq;
              const isWhiteLastPiece = showLastMovedPieces && resolvedLastMovedPieces.w === sq;
              const isBlackLastPiece = showLastMovedPieces && resolvedLastMovedPieces.b === sq;
              const isLast =
                lastMove &&
                (lastMove.from === sq || (lastMove.to === sq && !isWhiteLastPiece && !isBlackLastPiece));
              const isLegal = preferences.showLegalMoves && legalTargets.has(sq);
              const isHighlight = highlightSquares.includes(sq);
              const isHint = selectedHintSquare === sq;
              const isCheck = kingInCheckSquare === sq;
              const isDragTarget = dragOver === sq;
              const isCenter = CENTER_SQUARES.includes(sq);
              const isThreatened = preferences.showThreatenedPieces && overlays.threatenedSquares.has(sq);
              const isDefended = preferences.showDefendedPieces && overlays.defendedSquares.has(sq);
              const isAttacked =
                preferences.showAttackedSquares &&
                (activeTurn === 'w' ? overlays.attackedByBlack.has(sq) : overlays.attackedByWhite.has(sq));
              const isSlidingHere = slideAnim && slideAnim.to === sq;
              const isCaptureBurst = captureBurstSq === sq;

              return (
                <div
                  key={sq}
                  data-square={sq}
                  onClick={() => handleSquareClick(sq)}
                  onMouseDown={(e) => handleRightDown(sq, e)}
                  onMouseUp={(e) => handleRightUp(sq, e)}
                  onContextMenu={(e) => {
                    if (allowAnnotations) e.preventDefault();
                  }}
                  onDragOver={(e) => {
                    if (!interactive) return;
                    e.preventDefault();
                    if (dragOver !== sq) setDragOver(sq);
                  }}
                  onDragLeave={() => {
                    if (dragOver === sq) setDragOver(null);
                  }}
                  onDrop={(e) => {
                    if (!interactive) return;
                    e.preventDefault();
                    const from = (e.dataTransfer.getData('text/plain') || dragFrom) as Square | null;
                    setDragOver(null);
                    setDragFrom(null);
                    if (from && from !== sq) tryMove(from, sq);
                  }}
                  style={{
                    backgroundColor: isLight ? theme.light : theme.dark,
                    backgroundImage: isCartoon
                      ? isLight
                        ? 'linear-gradient(155deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 60%)'
                        : 'linear-gradient(155deg, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.08) 100%)'
                      : undefined,
                  }}
                  className={`relative flex touch-manipulation items-center justify-center ${
                    isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                  } ${interactive || onSquareSelect ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {/* Custom right-click highlight */}
                  {userMarks[sq] && (
                    <div
                      className={`pointer-events-none absolute inset-0 ${isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''}`}
                      style={{
                        backgroundColor: `${userMarks[sq]}44`,
                        boxShadow: `inset 0 0 0 2px ${userMarks[sq]}CC`,
                      }}
                    />
                  )}

                  {/* Last move origin/standard tint */}
                  {isLast && (
                    <div
                      className={`pointer-events-none absolute inset-0 ${isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''}`}
                      style={{
                        backgroundColor: isCartoon
                          ? theme.lastMoveBg || 'rgba(250, 204, 21, 0.38)'
                          : 'rgba(229, 184, 92, 0.30)',
                      }}
                    />
                  )}

                  {/* White's last-moved piece highlight (Royal Azure border + translucent square glow) */}
                  {isWhiteLastPiece && (
                    <div
                      data-last-moved="w"
                      className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                        isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                      }`}
                      style={{
                        backgroundColor: isCartoon
                          ? 'rgba(14, 165, 233, 0.22)'
                          : 'rgba(56, 189, 248, 0.18)',
                        boxShadow: isCartoon
                          ? 'inset 0 0 0 1.5px rgba(255,255,255,0.88), inset 0 0 0 3.5px #0EA5E9, inset 0 0 12px rgba(14, 165, 233, 0.34)'
                          : 'inset 0 0 0 1px rgba(255,255,255,0.72), inset 0 0 0 3px #38BDF8, inset 0 0 12px rgba(37, 99, 235, 0.32)',
                      }}
                    />
                  )}

                  {/* Black's last-moved piece highlight (Warm Coral-Amber border + translucent square glow) */}
                  {isBlackLastPiece && (
                    <div
                      data-last-moved="b"
                      className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                        isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                      }`}
                      style={{
                        backgroundColor: isCartoon
                          ? 'rgba(249, 115, 22, 0.22)'
                          : 'rgba(249, 115, 22, 0.18)',
                        boxShadow: isCartoon
                          ? 'inset 0 0 0 1.5px rgba(255,247,237,0.88), inset 0 0 0 3.5px #EA580C, inset 0 0 12px rgba(249, 115, 22, 0.34)'
                          : 'inset 0 0 0 1px rgba(15,23,42,0.72), inset 0 0 0 3px #F97316, inset 0 0 12px rgba(234, 88, 12, 0.34)',
                      }}
                    />
                  )}

                  {/* Selected square */}
                  {isSelected && (
                    <div
                      className={`pointer-events-none absolute inset-0 ${
                        isCartoon
                          ? 'rounded-[6px] sm:rounded-[8px] ring-3 ring-inset ring-white/90'
                          : 'ring-2 ring-inset ring-[#E5B85C]'
                      }`}
                      style={{
                        backgroundColor: isCartoon
                          ? theme.selectedBg || 'rgba(253, 224, 71, 0.65)'
                          : 'rgba(229, 184, 92, 0.50)',
                      }}
                    />
                  )}

                  {/* Lesson explanation highlight */}
                  {isHighlight && !isSelected && (
                    <div
                      className={`pointer-events-none absolute inset-0 bg-[#22C55E]/28 ring-2 ring-inset ring-[#22C55E]/70 ${
                        isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                      }`}
                    />
                  )}

                  {/* Hint square */}
                  {isHint && (
                    <div
                      className={`pointer-events-none absolute inset-0 bg-[#38BDF8]/35 ring-2 ring-inset ring-[#38BDF8] ${
                        isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                      }`}
                    />
                  )}

                  {/* Center control overlay */}
                  {preferences.showCenterControl && isCenter && (
                    <div className="pointer-events-none absolute inset-0 flex items-start justify-end p-0.5 ring-1 ring-inset ring-[#E5B85C]/70">
                      <span className="rounded bg-[#101827]/80 px-1 font-mono text-[9px] font-bold leading-tight text-[#E5B85C] tabular-nums">
                        {overlays.centerControl[sq].w}/{overlays.centerControl[sq].b}
                      </span>
                    </div>
                  )}

                  {/* Attacked squares overlay */}
                  {isAttacked && !piece && (
                    <div className={`pointer-events-none absolute inset-0 bg-[#EF4444]/18 ${isCartoon ? 'rounded-[6px]' : ''}`} />
                  )}

                  {/* Defended piece ring */}
                  {isDefended && piece && !isThreatened && (
                    <div className="pointer-events-none absolute inset-0.5 rounded-full ring-2 ring-[#22C55E]/55" />
                  )}

                  {/* Threatened piece indicator */}
                  {isThreatened && piece && (
                    <div className="pointer-events-none absolute inset-0.5 rounded-md ring-2 ring-[#EF4444]/80" />
                  )}

                  {/* Check alert (color + icon badge for accessibility) */}
                  {isCheck && (
                    <>
                      <div
                        className={`pointer-events-none absolute inset-0 ${
                          isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                        } ${animationsEnabled && fx.checkPulse ? 'animate-check-pulse' : ''}`}
                        style={{
                          background:
                            'radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(239,68,68,0.28) 68%, transparent 100%)',
                        }}
                      />
                      <span
                        className="pointer-events-none absolute top-0.5 right-0.5 z-30 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-600 text-[9px] font-black text-white shadow sm:h-4 sm:w-4 sm:text-[10px]"
                        aria-label="King in check"
                      >
                        !
                      </span>
                    </>
                  )}

                  {/* Capture burst effect */}
                  {isCaptureBurst && (
                    <div
                      className="animate-capture-burst pointer-events-none absolute inset-1 z-20 rounded-full border-4 border-amber-300"
                      aria-hidden="true"
                    />
                  )}

                  {/* Drag over target */}
                  {isDragTarget && (
                    <div
                      className={`pointer-events-none absolute inset-0 ring-3 ring-inset ring-white/90 ${
                        isCartoon ? 'rounded-[6px] sm:rounded-[8px]' : ''
                      }`}
                    />
                  )}

                  {/* Piece */}
                  {piece && hidePieces !== 'all' && (
                    <div
                      key={isSlidingHere ? `slide-${slideAnim.key}` : undefined}
                      draggable={interactive && piece.color === chess.turn()}
                      onDragStart={(e) => {
                        if (!interactive || piece.color !== chess.turn()) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData('text/plain', sq);
                        setDragFrom(sq);
                        setSelectedSquare(sq);
                      }}
                      onDragEnd={() => {
                        setDragFrom(null);
                        setDragOver(null);
                      }}
                      style={
                        isSlidingHere
                          ? ({
                              '--slide-dx': `${slideAnim.dx}%`,
                              '--slide-dy': `${slideAnim.dy}%`,
                              animationDuration: `${slideDurationMs}ms`,
                            } as React.CSSProperties)
                          : { transitionDuration: animationsEnabled ? `${slideDurationMs}ms` : '0ms' }
                      }
                      className={`relative z-10 flex items-center justify-center transition-transform ${
                        isCartoon ? 'h-[90%] w-[90%]' : 'h-[86%] w-[86%]'
                      } ${isSlidingHere ? 'animate-piece-slide' : ''} ${
                        hidePieces === 'fade' ? 'opacity-20 blur-[1px]' : ''
                      } ${
                        dragFrom === sq
                          ? 'scale-110 opacity-70'
                          : isSelected && isCartoon && animationsEnabled
                            ? 'scale-110 -translate-y-0.5'
                            : 'hover:scale-[1.05]'
                      } ${interactive && piece.color === chess.turn() ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    >
                      <ChessPieceIcon
                        type={piece.type}
                        color={piece.color}
                        style={pieceStyle}
                        customArtUrl={getCustomPieceArt(piece.color, piece.type)}
                      />
                    </div>
                  )}

                  {/* Legal move indicators (distinct shapes for color-independence) */}
                  {isLegal && !piece && (
                    <div
                      className={`pointer-events-none relative z-20 rounded-full ${
                        isCartoon
                          ? `h-[30%] w-[30%] ring-2 ring-white/85 shadow-sm ${
                              animationsEnabled && fx.legalGlow ? 'animate-legal-dot' : ''
                            }`
                          : 'h-[28%] w-[28%] bg-slate-900/35 ring-1 ring-white/25'
                      }`}
                      style={isCartoon ? { backgroundColor: theme.legalDot || theme.accent || '#EC4899' } : undefined}
                    />
                  )}
                  {isLegal && piece && (
                    <div
                      className={`pointer-events-none absolute inset-1 z-20 rounded-full ${
                        isCartoon ? 'border-4 border-dashed' : 'ring-4 ring-slate-900/40'
                      }`}
                      style={isCartoon ? { borderColor: theme.legalDot || theme.accent || '#EC4899' } : undefined}
                    />
                  )}

                  {/* Rank coordinate */}
                  {preferences.showCoordinates && fIdx === 0 && (
                    <span
                      className="pointer-events-none absolute top-0.5 left-0.5 font-mono text-[8px] font-bold leading-none sm:left-1 sm:text-[10px]"
                      style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                    >
                      {rank}
                    </span>
                  )}

                  {/* File coordinate */}
                  {preferences.showCoordinates && rIdx === 7 && (
                    <span
                      className="pointer-events-none absolute right-0.5 bottom-0.5 font-mono text-[8px] font-bold leading-none sm:right-1 sm:text-[10px]"
                      style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                    >
                      {file}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* SVG Directional Arrows Layer */}
        {showArrows && (
          <svg
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 z-30 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              {combinedArrows.map((arr, idx) => (
                <marker
                  key={`m_${idx}`}
                  id={`${markerPrefix}-ah-${idx}`}
                  markerWidth="4"
                  markerHeight="4"
                  refX="2.8"
                  refY="2"
                  orient="auto"
                >
                  <polygon points="0 0, 4 2, 0 4" fill={arr.color || '#E5B85C'} opacity="0.94" />
                </marker>
              ))}
            </defs>
            {combinedArrows.map((arr, idx) => {
              if (!arr.from || !arr.to || arr.from.length !== 2 || arr.to.length !== 2) return null;
              const start = squareToPercent(arr.from, orientation);
              const end = squareToPercent(arr.to, orientation);
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const len = Math.hypot(dx, dy) || 1;
              const x2 = end.x - (dx / len) * 2.4;
              const y2 = end.y - (dy / len) * 2.4;
              return (
                <line
                  key={`${arr.from}-${arr.to}-${idx}`}
                  x1={start.x}
                  y1={start.y}
                  x2={x2}
                  y2={y2}
                  stroke={arr.color || '#E5B85C'}
                  strokeWidth={arr.dashed ? '1.5' : isCartoon ? '2.2' : '1.9'}
                  strokeDasharray={arr.dashed ? '2.8 2.2' : undefined}
                  strokeLinecap="round"
                  opacity={arr.dashed ? '0.84' : '0.9'}
                  markerEnd={`url(#${markerPrefix}-ah-${idx})`}
                />
              );
            })}
          </svg>
        )}

        {/* Checkmate Celebration Ribbon (non-blocking top banner) */}
        {isCheckmate && animationsEnabled && fx.celebrationConfetti && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center">
            <div className="animate-chess-pop rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-violet-500 px-4 py-1 text-xs font-extrabold text-white shadow-lg">
              Checkmate!
            </div>
          </div>
        )}

        {/* Pawn Promotion Picker */}
        {promotionPending && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-xs">
            <div
              className={`p-3 shadow-2xl sm:p-4 ${
                isCartoon
                  ? 'animate-chess-pop rounded-2xl border-2 border-pink-400 bg-white sm:rounded-3xl dark:bg-[#1E1B42]'
                  : 'rounded-xl border border-[#E5B85C]/40 bg-[#182235]'
              }`}
            >
              <p
                className={`mb-2 text-center text-[11px] font-bold tracking-wider uppercase sm:mb-3 sm:text-xs ${
                  isCartoon ? 'text-slate-900 dark:text-white' : 'text-[#F8FAFC]'
                }`}
              >
                Promote Pawn
              </p>
              <div className="flex gap-1.5 sm:gap-2">
                {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    onClick={() => {
                      if (onMove) onMove(promotionPending.from, promotionPending.to, promo);
                      setPromotionPending(null);
                    }}
                    className={`h-11 w-11 p-1 transition hover:scale-105 sm:h-14 sm:w-14 sm:p-1.5 ${
                      isCartoon
                        ? 'rounded-xl border-2 border-violet-300 bg-violet-50 hover:border-pink-400 sm:rounded-2xl dark:border-violet-500/60 dark:bg-[#312E5B]'
                        : 'rounded-lg border border-slate-600/60 bg-[#202D42] hover:border-[#E5B85C] hover:bg-[#2a3b55]'
                    }`}
                  >
                    <ChessPieceIcon
                      type={promo}
                      color={promotionPending.color}
                      style={pieceStyle}
                      customArtUrl={getCustomPieceArt(promotionPending.color, promo)}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPromotionPending(null)}
                className={`mt-3 w-full text-center text-xs font-medium ${
                  isCartoon ? 'text-slate-500 hover:text-slate-900 dark:text-slate-300' : 'text-[#AAB7C9] hover:text-white'
                }`}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Theme Switcher button accessible right next to the board */}
      {showThemeShortcut && interactive && (
        <button
          type="button"
          onClick={openThemeModal}
          aria-label="Change chessboard theme"
          title="Change chessboard theme"
          className={`mt-1.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition sm:min-h-0 sm:px-2 sm:py-1 ${
            isCartoon
              ? 'bg-pink-500/15 text-pink-700 hover:bg-pink-500/25 dark:bg-pink-400/20 dark:text-pink-200'
              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#182235]'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
          <span>{isCartoon ? `Cartoon · ${theme.name}` : `Classic · ${theme.name}`}</span>
        </button>
      )}
    </div>
  );
};
