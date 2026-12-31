import React, { useState } from 'react';
import {
  Shield,
  Crown,
  Sparkles,
  Flame,
  Award,
  Zap,
  Target,
  Compass,
  Star,
  Swords,
} from 'lucide-react';

interface AvatarDisplayProps {
  avatarId?: string;
  frameId?: string;
  imageSrc?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  showBadge?: boolean;
  className?: string;
  altText?: string;
}

const SIZE_MAP = {
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
  xl: 'w-28 h-28',
  '2xl': 'w-36 h-36',
};

const FRAME_STYLES: Record<string, { border: string; glow: string; label: string }> = {
  frame_wood: {
    border: 'border-4 border-amber-800/80 shadow-md',
    glow: '',
    label: 'Wood',
  },
  frame_bronze: {
    border: 'border-4 border-[#CD7F32] shadow-[0_0_12px_rgba(205,127,50,0.5)]',
    glow: 'ring-2 ring-[#CD7F32]/50',
    label: 'Bronze',
  },
  frame_silver: {
    border: 'border-4 border-slate-300 shadow-[0_0_15px_rgba(203,213,225,0.6)]',
    glow: 'ring-2 ring-white/60',
    label: 'Silver',
  },
  frame_gold: {
    border: 'border-4 border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.7)]',
    glow: 'ring-2 ring-amber-300/80',
    label: 'Gold',
  },
  frame_neon: {
    border: 'border-4 border-cyan-400 shadow-[0_0_25px_rgba(34,211,238,0.8)]',
    glow: 'ring-2 ring-fuchsia-500/80 animate-pulse',
    label: 'Neon',
  },
  frame_laurel: {
    border: 'border-4 border-emerald-400 shadow-[0_0_22px_rgba(52,211,153,0.7)]',
    glow: 'ring-2 ring-amber-400/70',
    label: 'Laurel',
  },
  frame_amethyst: {
    border: 'border-4 border-purple-500 shadow-[0_0_22px_rgba(168,85,247,0.8)]',
    glow: 'ring-2 ring-purple-300/70',
    label: 'Amethyst',
  },
  frame_emerald: {
    border: 'border-4 border-emerald-500 shadow-[0_0_18px_rgba(16,185,129,0.7)]',
    glow: 'ring-2 ring-emerald-300/60',
    label: 'Emerald',
  },
  frame_diamond: {
    border: 'border-4 border-sky-300 shadow-[0_0_30px_rgba(56,189,248,0.9)]',
    glow: 'ring-4 ring-cyan-200/90 animate-pulse',
    label: 'Diamond',
  },
  frame_flame: {
    border: 'border-4 border-orange-500 shadow-[0_0_25px_rgba(249,115,22,0.9)]',
    glow: 'ring-2 ring-red-500/80',
    label: 'Inferno',
  },
};

export const AvatarDisplay: React.FC<AvatarDisplayProps> = ({
  avatarId = 'avatar_pawn_scout',
  frameId = 'frame_wood',
  imageSrc,
  size = 'md',
  showBadge = false,
  className = '',
  altText = 'Chess Avatar',
}) => {
  const [imgError, setImgError] = useState(false);
  const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;
  const frame = FRAME_STYLES[frameId] || FRAME_STYLES.frame_wood;

  // Resolved image url if available
  let resolvedSrc = imageSrc;
  if (!resolvedSrc) {
    if (avatarId === 'avatar_pawn_scout') resolvedSrc = '/src/assets/images/avatar_pawn_scout_1798515161456.jpg';
    else if (avatarId === 'avatar_knight_valiant') resolvedSrc = '/src/assets/images/avatar_knight_valiant_1798515161903.jpg';
    else if (avatarId === 'avatar_rook_golem') resolvedSrc = '/src/assets/images/avatar_rook_golem_1798515162536.jpg';
    else if (avatarId === 'avatar_queen_regina') resolvedSrc = '/src/assets/images/avatar_queen_regina_1798515162122.jpg';
  }

  // Fallback vector theme per avatar
  const renderSvgFallback = () => {
    switch (avatarId) {
      case 'avatar_mystic_bishop':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-purple-600 via-indigo-700 to-violet-900 text-purple-200">
            <Sparkles className="h-1/2 w-1/2 animate-spin-slow drop-shadow" />
          </div>
        );
      case 'avatar_king_zenith':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-500 via-orange-600 to-yellow-700 text-amber-100">
            <Crown className="h-1/2 w-1/2 drop-shadow-md" />
          </div>
        );
      case 'avatar_tactics_fox':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-500 via-amber-600 to-red-600 text-orange-100">
            <Zap className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_wise_owl':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-700 via-indigo-800 to-slate-900 text-sky-200">
            <Target className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_cyber_knight':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-cyan-600 via-fuchsia-700 to-slate-950 text-cyan-200">
            <Shield className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_flame_dragon':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-red-600 via-orange-600 to-amber-700 text-yellow-100">
            <Flame className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_polar_bear':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-sky-400 via-blue-600 to-indigo-800 text-white">
            <Shield className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_cosmic_star':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-600 via-pink-600 to-indigo-900 text-yellow-200">
            <Star className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_golden_lion':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-400 via-yellow-600 to-orange-700 text-white">
            <Award className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_samurai_ronin':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-700 via-red-800 to-zinc-950 text-rose-100">
            <Swords className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
      case 'avatar_champion_phoenix':
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-400 via-rose-600 to-red-800 text-amber-200">
            <Flame className="h-1/2 w-1/2 drop-shadow animate-pulse" />
          </div>
        );
      default:
        return (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-500 via-purple-600 to-pink-600 text-white">
            <Compass className="h-1/2 w-1/2 drop-shadow" />
          </div>
        );
    }
  };

  return (
    <div className={`relative inline-block shrink-0 ${sizeClass} ${className}`}>
      <div
        className={`relative h-full w-full overflow-hidden rounded-2xl transition-transform duration-200 ${frame.border} ${frame.glow} bg-slate-800`}
      >
        {resolvedSrc && !imgError ? (
          <img
            src={resolvedSrc}
            alt={altText}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          renderSvgFallback()
        )}
      </div>

      {showBadge && (
        <span
          title={frame.label}
          className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] text-amber-400 shadow ring-1 ring-white/30"
        >
          <Award className="h-3 w-3" />
        </span>
      )}
    </div>
  );
};
