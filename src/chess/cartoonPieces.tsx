import React from 'react';

interface CartoonPieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  className?: string;
}

/**
 * Original 2D cartoon chess piece illustrations designed as one cohesive game set.
 * - Rounded, friendly silhouettes with instant recognizability at small sizes.
 * - High-contrast warm ivory White vs rich twilight-indigo Black with crisp outlines.
 * - Subtle cel-shaded depth, specular shine, and coordinated gold/coral crown accents.
 */
export const CartoonChessPiece: React.FC<CartoonPieceProps> = ({
  type,
  color,
  className = 'w-full h-full',
}) => {
  const isWhite = color === 'w';
  const fillMain = isWhite ? '#FFFBF0' : '#312E5B';
  const fillShade = isWhite ? '#E5D8C0' : '#1E1B42';
  const fillHighlight = isWhite ? '#FFFFFF' : '#565196';
  const stroke = isWhite ? '#24294A' : '#14122B';
  const rimLight = isWhite ? '#FFFFFF' : '#A5B4FC';
  const accent = isWhite ? '#F59E0B' : '#F472B6';
  const accentDeep = isWhite ? '#D97706' : '#DB2777';
  const gem = isWhite ? '#38BDF8' : '#22D3EE';
  const label = `${isWhite ? 'White' : 'Black'} ${type}`;

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-label={label}
      style={{
        filter: isWhite
          ? 'drop-shadow(0 2.5px 1.6px rgba(24, 24, 58, 0.32))'
          : 'drop-shadow(0 2.5px 1.8px rgba(10, 10, 30, 0.48))',
      }}
    >
      {/* PAWN: Plump friendly acorn-helmet silhouette */}
      {type === 'p' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Base pedestal */}
          <path d="M16 54h32c2.2 0 3.5-1.5 3-3.6-1-4-6-6.9-19-6.9s-18 2.9-19 6.9c-.5 2.1.8 3.6 3 3.6z" fill={fillShade} />
          <ellipse cx="32" cy="49.5" rx="16.5" ry="2.2" fill={fillMain} stroke="none" opacity="0.6" />
          {/* Torso */}
          <path d="M23.5 31c-2.5 5-4.8 9.8-5.2 14.5h27.4c-.4-4.7-2.7-9.5-5.2-14.5z" fill={fillMain} />
          <path d="M36 31c1.8 5 3.6 9.8 4 14.5h5.7c-.4-4.7-2.7-9.5-5.2-14.5z" fill={fillShade} stroke="none" />
          {/* Collar ring */}
          <rect x="20.5" y="27.5" width="23" height="6" rx="3" fill={accent} />
          {/* Head sphere */}
          <circle cx="32" cy="18.5" r="10.5" fill={fillMain} />
          <path d="M37 11a10.5 10.5 0 0 1-8 17.2 10.5 10.5 0 0 0 8-17.2z" fill={fillShade} stroke="none" />
          {/* Friendly glossy highlight */}
          <ellipse cx="27.5" cy="14.5" rx="3.2" ry="2.1" transform="rotate(-24 27.5 14.5)" fill={fillHighlight} stroke="none" opacity={isWhite ? 0.95 : 0.72} />
          {/* Subtle cute rim */}
          <path d="M21 49h22" fill="none" stroke={rimLight} strokeWidth="1.6" opacity="0.55" />
          {/* Re-stroke head crisp */}
          <circle cx="32" cy="18.5" r="10.5" fill="none" stroke={stroke} strokeWidth="2.8" />
          <path d="M23.5 31c-2.5 5-4.8 9.8-5.2 14.5h27.4c-.4-4.7-2.7-9.5-5.2-14.5z" fill="none" stroke={stroke} strokeWidth="2.8" />
        </g>
      )}

      {/* ROOK: Chunky castle tower with bold crenellations & arched window */}
      {type === 'r' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Base */}
          <path d="M13 55h38c2 0 3.2-1.5 2.7-3.4-.9-3.4-3.8-5.6-8.7-5.6H19c-4.9 0-7.8 2.2-8.7 5.6-.5 1.9.7 3.4 2.7 3.4z" fill={fillShade} />
          {/* Tower body */}
          <path d="M19 24l-2 22h30l-2-22z" fill={fillMain} />
          <path d="M37 24l1.5 22h8.5l-2-22z" fill={fillShade} stroke="none" />
          {/* Accent stripe band */}
          <rect x="17.5" y="21" width="29" height="5.5" rx="2.5" fill={accent} />
          {/* Battlement crown */}
          <path d="M15 21V11.5c0-1.1.9-2 2-2h5v4.5h6V9.5h8V14h6V9.5h5c1.1 0 2 .9 2 2V21z" fill={fillMain} />
          <path d="M40 9.5h7c1.1 0 2 .9 2 2V21h-9z" fill={fillShade} stroke="none" />
          {/* Arch gate window */}
          <path d="M27.5 41v-6.5a4.5 4.5 0 0 1 9 0V41z" fill={accentDeep} />
          <path d="M29.5 39.5v-5a2.5 2.5 0 0 1 5 0v5z" fill={gem} stroke="none" opacity="0.85" />
          {/* Gloss */}
          <rect x="21.5" y="28.5" width="3.5" height="12" rx="1.75" fill={fillHighlight} stroke="none" opacity={isWhite ? 0.9 : 0.55} />
          {/* Crisp outlines */}
          <path d="M19 24l-2 22h30l-2-22z" fill="none" stroke={stroke} strokeWidth="2.8" />
          <path d="M15 21V11.5c0-1.1.9-2 2-2h5v4.5h6V9.5h8V14h6V9.5h5c1.1 0 2 .9 2 2V21z" fill="none" stroke={stroke} strokeWidth="2.8" />
          <rect x="17.5" y="21" width="29" height="5.5" rx="2.5" fill="none" stroke={stroke} strokeWidth="2.8" />
        </g>
      )}

      {/* KNIGHT: Expressive heroic cartoon pony with flowing crest */}
      {type === 'n' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Flowing mane crest */}
          <path d="M35 12c7.5 0 14.5 5.5 16.5 14 1.2 5 .2 10.5-2.5 16H36c1-6 1-14-1-30z" fill={accent} />
          {/* Base */}
          <path d="M15 55h36c2 0 3.2-1.4 2.8-3.3-.9-3.9-5.5-6.2-17.8-6.2S16.1 47.8 15.2 51.7c-.4 1.9.8 3.3 2.8 3.3z" fill={fillShade} />
          {/* Horse head & neck */}
          <path
            d="M22 46c-.5-7 1.2-12.5 5-16.5-2.2-.8-4.5-.2-7.8 1.8-2.4 1.5-5.2 1.2-6.8-1-1.5-2.2-1.4-5.4.8-7.4l7-6.5c1.2-1.2 2.2-2.8 2.8-5.2.5-2 2.8-2.8 4.4-1.5l2.2 1.8c3.2-1.4 6.5-1.4 9.5 0 5.5 2.5 8.8 9.2 8.2 19-.4 5.5-1.6 10.5-2.8 15.5z"
            fill={fillMain}
          />
          <path d="M36 11.5c5.5 2.5 9.8 9 9.2 18.8-.4 5.5-1.6 10.7-2.8 15.7H34c2.8-8.2 4.8-20.5 2-34.5z" fill={fillShade} stroke="none" />
          {/* Inner ear */}
          <path d="M25 14l2.2 3.8" fill="none" stroke={accentDeep} strokeWidth="2.2" />
          {/* Friendly bright eye */}
          <circle cx="24" cy="21" r="2.7" fill={stroke} stroke="none" />
          <circle cx="23.2" cy="20.1" r="1" fill="#FFFFFF" stroke="none" />
          {/* Cute nostril & cheek */}
          <circle cx="15.5" cy="27.2" r="1.4" fill={stroke} stroke="none" />
          <ellipse cx="26.5" cy="25.5" rx="2.3" ry="1.4" fill={isWhite ? '#FBCFE8' : '#818CF8'} stroke="none" opacity="0.65" />
          {/* Specular shine */}
          <path d="M30.5 14.5c3.5 1 6.5 4.2 7.5 9" fill="none" stroke={rimLight} strokeWidth="2.2" opacity="0.7" />
          {/* Crisp outline */}
          <path
            d="M22 46c-.5-7 1.2-12.5 5-16.5-2.2-.8-4.5-.2-7.8 1.8-2.4 1.5-5.2 1.2-6.8-1-1.5-2.2-1.4-5.4.8-7.4l7-6.5c1.2-1.2 2.2-2.8 2.8-5.2.5-2 2.8-2.8 4.4-1.5l2.2 1.8c3.2-1.4 6.5-1.4 9.5 0 5.5 2.5 8.8 9.2 8.2 19-.4 5.5-1.6 10.5-2.8 15.5z"
            fill="none"
            stroke={stroke}
            strokeWidth="2.8"
          />
          <path d="M18.5 50.5h27" fill="none" stroke={rimLight} strokeWidth="1.5" opacity="0.5" />
        </g>
      )}

      {/* BISHOP: Rounded miter with diamond notch & jewel tip */}
      {type === 'b' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Base */}
          <path d="M14 55h36c2 0 3.2-1.5 2.7-3.4-1-3.8-6.4-6.4-20.7-6.4S12.3 47.8 11.3 51.6c-.5 1.9.7 3.4 2.7 3.4z" fill={fillShade} />
          {/* Stem */}
          <path d="M23.5 34l-3.5 11.5h24L40.5 34z" fill={fillMain} />
          <path d="M35.5 34l2.5 11.5h6L40.5 34z" fill={fillShade} stroke="none" />
          {/* Mitre dome */}
          <path d="M32 13c-9.5 5.2-13.5 12.8-9 20.5h18c4.5-7.7.5-15.3-9-20.5z" fill={fillMain} />
          <path d="M32 13c5.5 4.8 8.8 12.5 5.5 20.5H41c4.5-7.7.5-15.3-9-20.5z" fill={fillShade} stroke="none" />
          {/* Diagonal sash ribbon */}
          <path d="M24.2 21.5l10.2 10" fill="none" stroke={accent} strokeWidth="3.6" />
          {/* Collar ring */}
          <rect x="20" y="31.5" width="24" height="5.5" rx="2.75" fill={accent} />
          {/* Top finial gem */}
          <circle cx="32" cy="9.5" r="4.2" fill={gem} />
          <circle cx="30.8" cy="8.3" r="1.4" fill="#FFFFFF" stroke="none" opacity="0.9" />
          {/* Cross icon on mitre */}
          <path d="M32 18.5v7M28.5 22h7" fill="none" stroke={stroke} strokeWidth="2.4" opacity="0.7" />
          {/* Specular */}
          <ellipse cx="26.5" cy="19.5" rx="2.5" ry="4.5" transform="rotate(24 26.5 19.5)" fill={fillHighlight} stroke="none" opacity={isWhite ? 0.9 : 0.6} />
          {/* Crisp outlines */}
          <path d="M32 13c-9.5 5.2-13.5 12.8-9 20.5h18c4.5-7.7.5-15.3-9-20.5z" fill="none" stroke={stroke} strokeWidth="2.8" />
          <path d="M23.5 34l-3.5 11.5h24L40.5 34z" fill="none" stroke={stroke} strokeWidth="2.8" />
          <rect x="20" y="31.5" width="24" height="5.5" rx="2.75" fill="none" stroke={stroke} strokeWidth="2.8" />
        </g>
      )}

      {/* QUEEN: Radiant 5-point cartoon tiara with bright jewels */}
      {type === 'q' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Crown body */}
          <path d="M14.5 41L9.5 20l11 9.5L26 14l6 13.5L38 14l5.5 15.5 11-9.5-5 21z" fill={fillMain} />
          <path d="M32 27.5L38 14l5.5 15.5 11-9.5-5 21H32z" fill={fillShade} stroke="none" />
          {/* Jewels on band */}
          <rect x="13" y="40" width="38" height="7" rx="3.5" fill={accent} />
          <circle cx="23" cy="43.5" r="2.2" fill={gem} stroke={stroke} strokeWidth="1.4" />
          <circle cx="32" cy="43.5" r="2.6" fill="#FFFFFF" stroke={stroke} strokeWidth="1.4" />
          <circle cx="41" cy="43.5" r="2.2" fill={gem} stroke={stroke} strokeWidth="1.4" />
          {/* Base */}
          <path d="M13 55h38c2 0 3.2-1.5 2.7-3.4-.8-3.1-3.2-5-7.2-5H17.5c-4 0-6.4 1.9-7.2 5-.5 1.9.7 3.4 2.7 3.4z" fill={fillShade} />
          {/* Crown tip pearls */}
          <circle cx="9.5" cy="17.5" r="3.8" fill={accent} />
          <circle cx="26" cy="12" r="3.8" fill={gem} />
          <circle cx="32" cy="10" r="3.6" fill={accent} opacity="0" />
          <circle cx="38" cy="12" r="3.8" fill={gem} />
          <circle cx="54.5" cy="17.5" r="3.8" fill={accent} />
          {/* Specular shine */}
          <path d="M16.5 29l2.5 8" fill="none" stroke={fillHighlight} strokeWidth="2.8" opacity={isWhite ? 0.95 : 0.65} />
          {/* Crisp outline */}
          <path d="M14.5 41L9.5 20l11 9.5L26 14l6 13.5L38 14l5.5 15.5 11-9.5-5 21z" fill="none" stroke={stroke} strokeWidth="2.8" />
          <rect x="13" y="40" width="38" height="7" rx="3.5" fill="none" stroke={stroke} strokeWidth="2.8" />
        </g>
      )}

      {/* KING: Royal puffed crown topped with bold cross & jewel band */}
      {type === 'k' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Top royal cross */}
          <path d="M32 6v12M26.5 11.5h11" fill="none" stroke={accent} strokeWidth="5.8" strokeLinecap="round" />
          <path d="M32 6v12M26.5 11.5h11" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          {/* Side puffed lobes */}
          <path d="M16.5 41c-6.5-5.2-8-14.5-2.5-19.2 4.8-4.2 12.2-1.8 16.2 4.4V41z" fill={fillMain} />
          <path d="M47.5 41c6.5-5.2 8-14.5 2.5-19.2-4.8-4.2-12.2-1.8-16.2 4.4V41z" fill={fillShade} />
          {/* Center royal arch */}
          <path d="M23.5 41V22.5c0-4.2 3.8-7.5 8.5-7.5s8.5 3.3 8.5 7.5V41z" fill={fillMain} />
          <path d="M32 15c4.7 0 8.5 3.3 8.5 7.5V41H32z" fill={fillShade} stroke="none" />
          {/* Center jewel */}
          <circle cx="32" cy="27.5" r="4.2" fill={gem} stroke={stroke} strokeWidth="2" />
          <circle cx="30.7" cy="26.2" r="1.4" fill="#FFFFFF" stroke="none" opacity="0.9" />
          {/* Gold/Magenta collar band */}
          <rect x="13" y="40" width="38" height="7" rx="3.5" fill={accent} />
          {/* Base */}
          <path d="M12.5 55h39c2 0 3.2-1.5 2.7-3.4-.9-3.1-3.4-5-7.5-5H17.3c-4.1 0-6.6 1.9-7.5 5-.5 1.9.7 3.4 2.7 3.4z" fill={fillShade} />
          {/* Specular highlight */}
          <path d="M17.5 25c-2.8 2.2-3 6.2-1 9.5" fill="none" stroke={fillHighlight} strokeWidth="2.5" opacity={isWhite ? 0.95 : 0.65} />
          {/* Re-stroke royal arches cleanly */}
          <path d="M23.5 41V22.5c0-4.2 3.8-7.5 8.5-7.5s8.5 3.3 8.5 7.5V41z" fill="none" stroke={stroke} strokeWidth="2.8" />
          <rect x="13" y="40" width="38" height="7" rx="3.5" fill="none" stroke={stroke} strokeWidth="2.8" />
          <path d="M32 41v6" fill="none" stroke={accentDeep} strokeWidth="1.8" opacity="0.5" />
        </g>
      )}
    </svg>
  );
};
