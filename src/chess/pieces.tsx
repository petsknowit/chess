import React, { useState } from 'react';
import { CartoonChessPiece } from './cartoonPieces.tsx';
import type { PieceStyleId } from './types.ts';

interface PieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  style?: PieceStyleId;
  customArtUrl?: string | null;
  className?: string;
}

const UNICODE_MAP: Record<string, string> = {
  wp: '♙',
  wn: '♘',
  wb: '♗',
  wr: '♖',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  bn: '♞',
  bb: '♝',
  br: '♜',
  bq: '♛',
  bk: '♚',
};

/**
 * Crisp inline SVG chess pieces supporting four selectable visual styles:
 * - staunton: Classic balanced tournament silhouettes
 * - neo: Modern clean flat geometric style
 * - classic_serif: Editorial typographic chess glyphs
 * - cartoon: Playful original 2D cartoon illustrated game set
 * Also accepts optional customArtUrl (from Admin Appearance Management) with automatic SVG fallback.
 */
export const ChessPieceIcon: React.FC<PieceProps> = ({
  type,
  color,
  style = 'staunton',
  customArtUrl,
  className = 'w-full h-full',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (customArtUrl && !imgFailed) {
    return (
      <img
        src={customArtUrl}
        alt={`${color === 'w' ? 'White' : 'Black'} ${type}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`${className} object-contain select-none`}
      />
    );
  }

  if (style === 'cartoon') {
    return <CartoonChessPiece type={type} color={color} className={className} />;
  }

  if (style === 'classic_serif') {
    const glyph = UNICODE_MAP[`${color}${type}`];
    return (
      <svg viewBox="0 0 45 45" className={className} aria-label={`${color === 'w' ? 'White' : 'Black'} ${type}`}>
        <text
          x="22.5"
          y="33.5"
          textAnchor="middle"
          fontSize="34"
          fontFamily="'Georgia', 'Times New Roman', serif"
          fill={color === 'w' ? '#FFFDF7' : '#111827'}
          stroke={color === 'w' ? '#1E293B' : '#E2E8F0'}
          strokeWidth={color === 'w' ? '1.2' : '0.45'}
          style={{ userSelect: 'none' }}
        >
          {glyph}
        </text>
      </svg>
    );
  }

  const fill = color === 'w' ? (style === 'neo' ? '#F8FAFC' : '#FFFDF5') : style === 'neo' ? '#0F172A' : '#1C2434';
  const stroke = color === 'w' ? '#1E293B' : style === 'neo' ? '#334155' : '#0B0F1A';
  const accent = color === 'w' ? '#CBD5E1' : '#94A3B8';
  const strokeW = style === 'neo' ? 1.4 : 1.75;

  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      aria-label={`${color === 'w' ? 'White' : 'Black'} ${type}`}
      style={{
        filter:
          style === 'staunton'
            ? 'drop-shadow(0 1.5px 1.2px rgba(0,0,0,0.28))'
            : 'drop-shadow(0 1px 0.8px rgba(0,0,0,0.22))',
      }}
    >
      {type === 'p' && (
        <g fill={fill} stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 9c-2.2 0-4 1.8-4 4 0 .9.3 1.7.8 2.4-2 1.1-3.3 3.2-3.3 5.6 0 2 .9 3.8 2.4 5-3 1-7.4 5.6-7.4 13.5h23c0-7.9-4.4-12.5-7.4-13.5 1.5-1.2 2.4-3 2.4-5 0-2.4-1.3-4.5-3.3-5.6.5-.7.8-1.5.8-2.4 0-2.2-1.8-4-4-4z" />
          <path d="M12 36.5h21" fill="none" stroke={accent} strokeWidth={1.1} />
        </g>
      )}
      {type === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M11 14h23" fill="none" stroke={accent} strokeWidth={1} />
        </g>
      )}
      {type === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.4 2.9-5.6 7.4-8 9-3 2-2.8 4.3-5 4-1-.9 1.4-3 0-3-1 0 .2 1.2-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.9-1.9 2-3.5c-.7-1-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.8-2 2.5-3c1 0 1 3 1 3" />
          <circle cx="9.5" cy="25.5" r="0.8" fill={stroke} stroke="none" />
          <circle cx="14.5" cy="15.5" r="1.1" fill={stroke} stroke="none" />
          <path d="M24.5 10.4c4.5 1.8 10.5 7 10.5 28" fill="none" stroke={accent} strokeWidth={1.1} />
        </g>
      )}
      {type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.4-1 10.1.4 13.5-2 3.4 2.4 10.1 1 13.5 2 0 0 1.6.5 3 2-.7 1-1.6 1-3 .5-3.4-1-10.1.5-13.5-1-3.4 1.5-10.1 0-13.5 1-1.4.5-2.3.5-3-.5 1.4-1.9 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" />
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke={accent} strokeWidth={1.3} />
        </g>
      )}
      {type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2" />
          <circle cx="14" cy="9" r="2" />
          <circle cx="22.5" cy="8" r="2" />
          <circle cx="31" cy="9" r="2" />
          <circle cx="39" cy="12" r="2" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15L14 11v14L7 14l2 12z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke={accent} strokeWidth={1.2} />
        </g>
      )}
      {type === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.6V6M20 8h5" fill="none" strokeWidth={2} />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke={accent} strokeWidth={1.2} />
        </g>
      )}
    </svg>
  );
};
