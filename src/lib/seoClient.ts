import type { Opening } from '../chess/types.ts';

function setMeta(selector: string, attr: 'content' | 'href', value: string): void {
  const el = document.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

const TAB_SEO: Record<string, { title: string; description: string; path: string }> = {
  dashboard: {
    title: 'Gambit Academy — Interactive Chess Opening Trainer',
    description:
      'Master 38+ chess openings move-by-move with visual arrows, memory drills, puzzles, chess clocks, and game analysis. Start learning free.',
    path: '/',
  },
  hub: {
    title: 'Daily Puzzles, Skill Rating & Learning Paths — Gambit Academy',
    description:
      'Solve daily chess puzzles, track your 10 chess skill categories, follow structured learning paths, and claim daily streak rewards.',
    path: '/hub',
  },
  learn: {
    title: 'Beginner Chess Academy — Gambit Academy',
    description:
      'Learn chess from scratch in 10 interactive lessons covering the board, pieces, captures, check, checkmate, castling, and draws.',
    path: '/learn',
  },
  openings: {
    title: 'Chess Opening Library (38+ Guides) — Gambit Academy',
    description:
      'Browse 38+ interactive chess openings including the Italian Game, Ruy Lopez, Sicilian Defense, Caro-Kann, and Queen’s Gambit.',
    path: '/openings',
  },
  play: {
    title: 'Practice Chess Arena & Analysis — Gambit Academy',
    description:
      'Continue any opening vs AI or local 2-player, play with chess clocks, import PGN games, and view phase-by-phase analysis.',
    path: '/play',
  },
  coach: {
    title: 'AI Chess Coach, Game Analyzer & Weekly Reports — Gambit Academy',
    description:
      'Get grounded AI chess coaching, move-by-move PGN game analysis, weekly progress reports, and personalized next-step training plans.',
    path: '/coach',
  },
  train: {
    title: 'Chess Tactics & Endgame Trainer — Gambit Academy',
    description:
      'Train daily with Puzzle Rush, blindfold visualization drills, repertoire sparring, guided sessions, and key endgame patterns.',
    path: '/train',
  },
  explorer: {
    title: 'Chess Opening Explorer — Gambit Academy',
    description:
      'Compare popular chess opening branches, ECO classifications, win themes, and recommended move orders side by side.',
    path: '/explorer',
  },
  compete: {
    title: 'Leaderboards & Daily Streaks — Gambit Academy',
    description:
      'Track top learners, daily study streaks, mastery rankings, and academy XP milestones on Gambit Academy.',
    path: '/compete',
  },
  stats: {
    title: 'Personal Statistics — Gambit Academy',
    description:
      'Review your opening mastery percentages, quiz accuracy, activity heatmap, streak freezes, and printable certificates.',
    path: '/stats',
  },
  settings: {
    title: 'Settings & Upgrades — Gambit Academy',
    description: 'Customize your chessboard theme, piece style, membership, and unlockable academy tools.',
    path: '/settings',
  },
  rooms: {
    title: 'Online Multiplayer Rooms — Gambit Academy',
    description: 'Play live online chess games with friends in private Gambit Academy rooms.',
    path: '/rooms',
  },
  adventure: {
    title: 'Chess Adventure Mode — The Chess Kingdoms — Gambit Academy',
    description:
      'Travel through 6 fantasy chess worlds, defeat tactical bosses, earn stars, and conquer levels across Pawn Village to Grandmaster Castle.',
    path: '/adventure',
  },
  customization: {
    title: 'Avatar & Customization Vault — Gambit Academy',
    description:
      'Customize your chess identity with 18 illustrated avatars, prestigious profile frames, chess titles, and cartoon chessboard themes.',
    path: '/vault',
  },
  admin: {
    title: 'Admin Console — Gambit Academy',
    description: 'Gambit Academy administration console.',
    path: '/admin',
  },
};

export function updateClientSeo(tab: string, activeOpening?: Opening | null): void {
  if (typeof document === 'undefined') return;
  const origin = window.location.origin;

  let title: string;
  let description: string;
  let path: string;

  if (tab === 'openings' && activeOpening) {
    title = `${activeOpening.name} (${activeOpening.eco}) — Gambit Academy`;
    description = `Learn the ${activeOpening.name} (${activeOpening.eco}) for ${activeOpening.side}: ${activeOpening.summary}`.slice(0, 158);
    path = `/openings/${encodeURIComponent(activeOpening.id)}`;
  } else {
    const meta = TAB_SEO[tab] || TAB_SEO.dashboard;
    title = meta.title;
    description = meta.description;
    path = meta.path;
  }

  document.title = title;
  const canonical = `${origin}${path}`;
  setMeta('meta[name="description"]', 'content', description);
  setMeta('link[rel="canonical"]', 'href', canonical);
  setMeta('meta[property="og:url"]', 'content', canonical);
  setMeta('meta[property="og:title"]', 'content', title);
  setMeta('meta[property="og:description"]', 'content', description);
  setMeta('meta[name="twitter:title"]', 'content', title);
  setMeta('meta[name="twitter:description"]', 'content', description);
}

export function parseInitialRoute(pathname: string): { tab: string; openingId: string | null } {
  const clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const opMatch = clean.match(/^\/openings\/([^/]+)$/);
  if (opMatch) {
    return { tab: 'openings', openingId: decodeURIComponent(opMatch[1]) };
  }
  const map: Record<string, string> = {
    '/': 'dashboard',
    '/hub': 'hub',
    '/coach': 'coach',
    '/learn': 'learn',
    '/openings': 'openings',
    '/play': 'play',
    '/train': 'train',
    '/explorer': 'explorer',
    '/compete': 'compete',
    '/stats': 'stats',
    '/settings': 'settings',
    '/rooms': 'rooms',
    '/adventure': 'adventure',
    '/vault': 'customization',
    '/admin': 'admin',
  };
  if (clean.startsWith('/tutorials/')) {
    return { tab: 'openings', openingId: null };
  }
  return { tab: map[clean] || 'dashboard', openingId: null };
}
