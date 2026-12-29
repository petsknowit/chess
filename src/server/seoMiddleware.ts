import type { NextFunction, Request, Response } from 'express';
import { getAllOpenings, getSetting, queryAll, queryOne } from './chessDb.ts';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLd(obj: unknown): string {
  // Prevent closing </script> injection inside JSON-LD blocks
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function truncate(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function resolveSeoBaseUrl(): string {
  const seo = getSetting<{ canonicalUrl?: string }>('seo_global', {});
  const raw = (
    seo.canonicalUrl ||
    process.env['APP_URL'] ||
    'https://ais-pre-kml7gbspeolfbmy7vcrhps-553454977069.us-east5.run.app'
  ).trim();
  if (/^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return 'https://ais-pre-kml7gbspeolfbmy7vcrhps-553454977069.us-east5.run.app';
}

function isSafeRedirectTarget(target: string): boolean {
  const trimmed = target.trim();
  if (!trimmed) return false;
  // Allow safe internal paths or https/http URLs only
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function seoRedirectMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  const reqPath = req.path || '/';
  if (reqPath.startsWith('/api/') || reqPath.startsWith('/auth/') || reqPath.startsWith('/assets/')) {
    next();
    return;
  }
  try {
    const row = queryOne<{ to_path: string; status_code: string }>(
      'SELECT to_path, status_code FROM seo_redirects WHERE from_path = ? LIMIT 1',
      [reqPath]
    );
    if (row && isSafeRedirectTarget(row.to_path) && row.to_path !== reqPath) {
      const code = row.status_code === '302' ? 302 : 301;
      res.redirect(code, row.to_path);
      return;
    }
  } catch {
    // ignore missing table during startup
  }
  next();
}

export function noIndexPrivateHeaders(req: Request, res: Response, next: NextFunction): void {
  if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
}

interface PageMeta {
  title: string;
  description: string;
  canonicalPath: string;
  ogType: 'website' | 'article';
  noindex?: boolean;
  jsonLd: unknown;
  fallbackHtml: string;
}

const STATIC_ROUTE_META: Record<string, { title: string; description: string; heading: string; body: string }> = {
  '/learn': {
    title: 'Beginner Chess Academy — Gambit Academy',
    description:
      'Learn chess from scratch in 10 interactive lessons covering the board, pieces, captures, check, checkmate, castling, draws, and first strategy.',
    heading: 'Beginner Chess Academy (10 Interactive Lessons)',
    body: 'Step-by-step interactive course for complete beginners covering board coordinates, piece movement, capturing, check, checkmate, special moves, draw rules, and opening strategy.',
  },
  '/openings': {
    title: 'Chess Opening Library (38+ Guides) — Gambit Academy',
    description:
      'Explore 38+ interactive chess openings including the Italian Game, Ruy Lopez, Sicilian Defense, Caro-Kann, French Defense, and Queen’s Gambit.',
    heading: 'Interactive Chess Opening Library',
    body: 'Browse 38+ curated White and Black chess openings with ECO codes, visual tactical arrows, branching variations, spaced-repetition memory drills, and quizzes.',
  },
  '/play': {
    title: 'Practice Chess Arena & Analysis — Gambit Academy',
    description:
      'Continue any opening straight into a live game vs AI or local 2-player, use chess clocks, import PGN games, and inspect phase-by-phase analysis.',
    heading: 'Practice Chess Arena & Post-Game Analysis',
    body: 'Play against adjustable engine difficulty, pass-and-play locally, explore middlegame continuations, time games with chess clocks, and analyze PGN games.',
  },
  '/train': {
    title: 'Chess Tactics & Endgame Trainer — Gambit Academy',
    description:
      'Sharpen your vision with Puzzle Rush, blindfold visualization drills, repertoire sparring, daily guided sessions, and key endgame patterns.',
    heading: 'Tactics, Endgame & Visualization Trainer',
    body: 'Train daily with Puzzle Rush, Square Color and Knight Path blindfold drills, personal repertoire sparring, and essential pawn, rook, and queen endgames.',
  },
  '/explorer': {
    title: 'Chess Opening Explorer — Gambit Academy',
    description:
      'Compare popular chess opening branches, ECO classifications, win themes, and recommended move orders in the Gambit Academy Opening Explorer.',
    heading: 'Interactive Chess Opening Explorer',
    body: 'Explore move-order ideas and compare classic White and Black opening systems side by side.',
  },
  '/compete': {
    title: 'Academy Leaderboards & Streaks — Gambit Academy',
    description:
      'Track top learners, daily study streaks, mastery rankings, and academy XP milestones on the Gambit Academy leaderboard.',
    heading: 'Gambit Academy Leaderboards & Challenges',
    body: 'Climb ranks by mastering chess openings, completing quizzes, and keeping your daily study streak alive.',
  },
};

export function resolvePageMeta(reqPath: string): PageMeta {
  const base = resolveSeoBaseUrl();
  const seo = getSetting<{ metaTitle?: string; metaDescription?: string; ogImageUrl?: string }>('seo_global', {});
  const ogImage = seo.ogImageUrl?.startsWith('http') ? seo.ogImageUrl : `${base}/og-image.jpg`;
  const cleanPath = reqPath.split('?')[0].replace(/\/+$/, '') || '/';

  // Private / auth / admin pages should not be indexed
  if (cleanPath === '/admin' || cleanPath === '/settings' || cleanPath === '/rooms') {
    return {
      title: 'Gambit Academy',
      description: 'Manage your Gambit Academy training account, preferences, and private game rooms.',
      canonicalPath: cleanPath,
      ogType: 'website',
      noindex: true,
      jsonLd: null,
      fallbackHtml: '<main><h1>Gambit Academy</h1></main>',
    };
  }

  // Opening detail page: /openings/:id
  const openingMatch = cleanPath.match(/^\/openings\/([^/]+)$/);
  if (openingMatch) {
    const id = decodeURIComponent(openingMatch[1]);
    const openings = getAllOpenings(false);
    const op = openings.find((o) => o.id === id);
    if (op) {
      const mainLine = op.variations[0]?.moves || [];
      const movePreview = mainLine
        .slice(0, 8)
        .map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san))
        .join(' ');
      const fullTitle = `${op.name} (${op.eco}) — Gambit Academy`;
      const title = fullTitle.length <= 60 ? fullTitle : truncate(`${op.name} — Gambit Academy`, 60);
      const description = truncate(
        `Learn the ${op.name} (${op.eco}) for ${op.side}: ${movePreview}. ${op.summary}`,
        158
      );
      const related = openings.filter((o) => o.id !== op.id && o.side === op.side).slice(0, 6);
      const pageUrl = `${base}/openings/${encodeURIComponent(op.id)}`;
      return {
        title,
        description,
        canonicalPath: `/openings/${encodeURIComponent(op.id)}`,
        ogType: 'article',
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Course',
              name: `${op.name} (${op.eco})`,
              description,
              provider: { '@type': 'Organization', name: 'Gambit Academy', sameAs: base },
              educationalLevel: op.difficulty,
              url: pageUrl,
              offers: {
                '@type': 'Offer',
                price: op.premium ? '4.99' : '0',
                priceCurrency: 'USD',
              },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Gambit Academy', item: `${base}/` },
                { '@type': 'ListItem', position: 2, name: 'Openings', item: `${base}/openings` },
                { '@type': 'ListItem', position: 3, name: op.name, item: pageUrl },
              ],
            },
          ],
        },
        fallbackHtml: `<main style="max-width:760px;margin:40px auto;padding:24px;font-family:system-ui,sans-serif">
  <nav aria-label="Breadcrumb"><a href="/">Gambit Academy</a> › <a href="/openings">Openings</a> › ${escapeHtml(op.name)}</nav>
  <h1>${escapeHtml(op.name)} (${escapeHtml(op.eco)})</h1>
  <p><strong>Side:</strong> ${escapeHtml(op.side)} · <strong>Level:</strong> ${escapeHtml(op.difficulty)}</p>
  <p>${escapeHtml(op.summary)}</p>
  ${movePreview ? `<p><strong>Main line:</strong> ${escapeHtml(movePreview)}</p>` : ''}
  ${
    mainLine.length > 0
      ? `<h2>Move-by-Move Explanation</h2><ol>${mainLine
          .slice(0, 14)
          .map(
            (m) =>
              `<li><strong>${escapeHtml(m.san)}</strong>: ${escapeHtml(m.whyThisMove || m.strategicObjective || '')}</li>`
          )
          .join('')}</ol>`
      : ''
  }
  ${
    related.length > 0
      ? `<h2>Related ${escapeHtml(op.side)} Openings</h2><ul>${related
          .map(
            (r) =>
              `<li><a href="/openings/${encodeURIComponent(r.id)}">${escapeHtml(r.name)} (${escapeHtml(r.eco)})</a></li>`
          )
          .join('')}</ul>`
      : ''
  }
</main>`,
      };
    }
  }

  // Tutorial detail page: /tutorials/:id
  const tutMatch = cleanPath.match(/^\/tutorials\/([^/]+)$/);
  if (tutMatch) {
    const id = decodeURIComponent(tutMatch[1]);
    try {
      const tut = queryOne<{ id: string; title: string; summary: string; difficulty: string; category: string }>(
        'SELECT id, title, content_md as summary, difficulty, category FROM tutorials WHERE id = ? AND published = 1 LIMIT 1',
        [id]
      );
      if (tut) {
        const title = truncate(`${tut.title} — Gambit Academy`, 60);
        const description = truncate(tut.summary || `Interactive chess lesson: ${tut.title}`, 158);
        const pageUrl = `${base}/tutorials/${encodeURIComponent(tut.id)}`;
        return {
          title,
          description,
          canonicalPath: `/tutorials/${encodeURIComponent(tut.id)}`,
          ogType: 'article',
          jsonLd: {
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'LearningResource',
                name: tut.title,
                description,
                educationalLevel: tut.difficulty,
                learningResourceType: 'Interactive Lesson',
                url: pageUrl,
                provider: { '@type': 'Organization', name: 'Gambit Academy', sameAs: base },
              },
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Gambit Academy', item: `${base}/` },
                  { '@type': 'ListItem', position: 2, name: 'Openings', item: `${base}/openings` },
                  { '@type': 'ListItem', position: 3, name: tut.title, item: pageUrl },
                ],
              },
            ],
          },
          fallbackHtml: `<main style="max-width:760px;margin:40px auto;padding:24px;font-family:system-ui,sans-serif">
  <nav aria-label="Breadcrumb"><a href="/">Gambit Academy</a> › <a href="/openings">Tutorials</a> › ${escapeHtml(tut.title)}</nav>
  <h1>${escapeHtml(tut.title)}</h1>
  <p><strong>Category:</strong> ${escapeHtml(tut.category)} · <strong>Level:</strong> ${escapeHtml(tut.difficulty)}</p>
  <p>${escapeHtml(tut.summary)}</p>
</main>`,
        };
      }
    } catch {
      // fall through to default meta
    }
  }

  // Static hub routes
  const staticEntry = STATIC_ROUTE_META[cleanPath];
  if (staticEntry) {
    const pageUrl = `${base}${cleanPath}`;
    return {
      title: truncate(staticEntry.title, 60),
      description: truncate(staticEntry.description, 158),
      canonicalPath: cleanPath,
      ogType: 'website',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Gambit Academy', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: staticEntry.heading, item: pageUrl },
        ],
      },
      fallbackHtml: `<main style="max-width:760px;margin:40px auto;padding:24px;font-family:system-ui,sans-serif">
  <h1>${escapeHtml(staticEntry.heading)}</h1>
  <p>${escapeHtml(staticEntry.body)}</p>
  <nav><a href="/">Home</a> · <a href="/learn">Beginner Academy</a> · <a href="/openings">Openings</a> · <a href="/play">Play</a> · <a href="/train">Train</a></nav>
</main>`,
    };
  }

  // Default Home page meta
  const homeTitle = truncate(seo.metaTitle || 'Gambit Academy — Interactive Chess Opening Trainer', 60);
  const homeDesc = truncate(
    seo.metaDescription ||
      'Master 38+ chess openings move-by-move with visual arrows, memory drills, puzzles, chess clocks, and game analysis. Start learning free at Gambit Academy.',
    158
  );
  const topOpenings = getAllOpenings(false).slice(0, 12);
  return {
    title: homeTitle,
    description: homeDesc,
    canonicalPath: '/',
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: 'Gambit Academy',
          url: `${base}/`,
          description: homeDesc,
        },
        {
          '@type': 'Organization',
          name: 'Gambit Academy',
          url: `${base}/`,
          logo: `${base}/pwa-512x512.png`,
        },
        {
          '@type': 'WebApplication',
          name: 'Gambit Academy',
          url: `${base}/`,
          image: ogImage,
          applicationCategory: 'EducationalApplication',
          operatingSystem: 'All',
          description: homeDesc,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        },
      ],
    },
    fallbackHtml: `<main style="max-width:760px;margin:40px auto;padding:24px;font-family:system-ui,sans-serif">
  <h1>Gambit Academy — Interactive Chess Opening Trainer</h1>
  <p>${escapeHtml(homeDesc)}</p>
  <nav aria-label="Academy Sections">
    <a href="/learn">Beginner Chess Academy</a> ·
    <a href="/openings">Opening Library</a> ·
    <a href="/play">Practice Arena</a> ·
    <a href="/train">Tactics &amp; Endgames</a> ·
    <a href="/explorer">Opening Explorer</a> ·
    <a href="/compete">Leaderboards</a>
  </nav>
  ${
    topOpenings.length > 0
      ? `<h2>Popular Chess Openings</h2><ul>${topOpenings
          .map(
            (o) =>
              `<li><a href="/openings/${encodeURIComponent(o.id)}">${escapeHtml(o.name)} (${escapeHtml(o.eco)})</a> — ${escapeHtml(o.summary)}</li>`
          )
          .join('')}</ul>`
      : ''
  }
</main>`,
  };
}

export function injectSeoIntoHtml(html: string, reqPath: string): string {
  const base = resolveSeoBaseUrl();
  const seo = getSetting<{ ogImageUrl?: string }>('seo_global', {});
  const ogImage = seo.ogImageUrl?.startsWith('http') ? seo.ogImageUrl : `${base}/og-image.jpg`;
  const meta = resolvePageMeta(reqPath);
  const canonicalUrl = `${base}${meta.canonicalPath}`;
  const robots = meta.noindex
    ? 'noindex, nofollow'
    : 'index, follow, max-image-preview:large, max-snippet:-1';

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${robots}" />`
  );
  out = out.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${meta.ogType}" />`
  );
  out = out.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`
  );

  if (meta.jsonLd) {
    out = out.replace(
      /<script\s+id="gambit-jsonld"\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script id="gambit-jsonld" type="application/ld+json">${safeJsonLd(meta.jsonLd)}</script>`
    );
  }

  out = out.replace(
    /<div\s+id="root">[\s\S]*?<\/div>/i,
    `<div id="root">${meta.fallbackHtml}</div>`
  );

  return out;
}

export function buildSitemapXml(): string {
  const base = resolveSeoBaseUrl();
  const today = new Date().toISOString().slice(0, 10);
  const openings = getAllOpenings(false);
  let tutorials: { id: string; updated_at: string }[] = [];
  try {
    tutorials = queryAll<{ id: string; updated_at: string }>(
      'SELECT id, updated_at FROM tutorials WHERE published = 1'
    );
  } catch {
    tutorials = [];
  }

  const staticPages = [
    { path: '/', changefreq: 'daily', priority: '1.0' },
    { path: '/openings', changefreq: 'weekly', priority: '0.9' },
    { path: '/learn', changefreq: 'weekly', priority: '0.9' },
    { path: '/train', changefreq: 'weekly', priority: '0.8' },
    { path: '/play', changefreq: 'weekly', priority: '0.8' },
    { path: '/explorer', changefreq: 'weekly', priority: '0.8' },
    { path: '/compete', changefreq: 'daily', priority: '0.7' },
  ];

  const entries = [
    ...staticPages.map((p) => ({
      loc: `${base}${p.path}`,
      lastmod: today,
      changefreq: p.changefreq,
      priority: p.priority,
    })),
    ...openings.map((o) => ({
      loc: `${base}/openings/${encodeURIComponent(o.id)}`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.8',
    })),
    ...tutorials.map((t) => ({
      loc: `${base}/tutorials/${encodeURIComponent(t.id)}`,
      lastmod: (t.updated_at || today).slice(0, 10),
      changefreq: 'monthly',
      priority: '0.7',
    })),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map(
      (u) =>
        `  <url><loc>${escapeHtml(u.loc)}</loc><lastmod>${escapeHtml(u.lastmod)}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`
    )
    .join('\n')}\n</urlset>`;
}
