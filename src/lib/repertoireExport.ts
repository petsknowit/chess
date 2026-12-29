import type { Opening, OpeningBreakdown } from '../chess/types.ts';
import { getOpeningBreakdown } from '../chess/openingBreakdowns.ts';

function formatMovesPgn(moves: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const n = Math.floor(i / 2) + 1;
    parts.push(`${n}. ${moves[i]}${moves[i + 1] ? ` ${moves[i + 1]}` : ''}`);
  }
  return parts.join(' ');
}

export function buildOpeningPgn(opening: Opening, breakdown?: OpeningBreakdown | null): string {
  const bd = breakdown ?? getOpeningBreakdown(opening.id);
  const blocks: string[] = [];

  for (const v of opening.variations || []) {
    const san = v.moves.map((m) => m.san);
    blocks.push(
      [
        `[Event "Gambit Academy — ${opening.name}"]`,
        `[Site "Gambit Academy"]`,
        `[ECO "${opening.eco}"]`,
        `[White "${opening.side === 'White' ? 'Student' : 'Opponent'}"]`,
        `[Black "${opening.side === 'Black' ? 'Student' : 'Opponent'}"]`,
        `[Variation "${v.name}"]`,
        `[Result "*"]`,
        '',
        `{ ${v.objective} } ${formatMovesPgn(san)} *`,
      ].join('\n')
    );
  }

  if (bd) {
    for (const m of bd.mistakesToAvoid || []) {
      if (m.demoMoves && m.demoMoves.length > 0) {
        blocks.push(
          [
            `[Event "Trap / Mistake — ${opening.name}"]`,
            `[Site "Gambit Academy"]`,
            `[ECO "${opening.eco}"]`,
            `[White "Study Line"]`,
            `[Black "Study Line"]`,
            `[Variation "${m.title}"]`,
            `[Result "*"]`,
            '',
            `{ ${m.whyBad} } ${formatMovesPgn(m.demoMoves)} *`,
          ].join('\n')
        );
      }
    }
  }

  return blocks.join('\n\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildStudySheetText(opening: Opening, breakdown?: OpeningBreakdown | null): string {
  const bd = breakdown ?? getOpeningBreakdown(opening.id);
  const lines: string[] = [
    `GAMBIT ACADEMY — STRATEGY STUDY SHEET`,
    `=====================================`,
    `${opening.name} (${opening.eco}) | Side: ${opening.side} | Category: ${opening.category}`,
    bd ? `Style: ${bd.playingStyle} | Difficulty: ${bd.difficultyRating}/5 | Study Time: ~${bd.estimatedLearningMinutes} min` : '',
    '',
  ];

  if (bd) {
    lines.push(
      `WHAT IS IT ABOUT?`,
      bd.whatIsItAbout,
      '',
      `WHITE PLAN: ${bd.strategy.whitePlan}`,
      `BLACK PLAN: ${bd.strategy.blackPlan}`,
      `CENTRAL SQUARES: ${bd.strategy.centralSquares.join(', ')}`,
      `PAWN BREAKS: ${bd.middlegamePlans.pawnBreaks.join(' · ')}`,
      '',
      `STRENGTHS:`,
      ...bd.advantages.map((a) => `  + ${a}`),
      '',
      `DRAWBACKS:`,
      ...bd.disadvantages.map((d) => `  - ${d}`),
      '',
      `MISTAKES TO AVOID:`,
      ...bd.mistakesToAvoid.map((m, i) => `  ${i + 1}. ${m.title} — ${m.whyBad}`),
      '',
      `KEY VARIATIONS:`,
      ...bd.variationGuides.map((v) => `  • ${v.name} (${v.difficulty}): ${formatMovesPgn(v.moves)}`),
    );
  }

  return lines.filter((l) => l !== undefined).join('\n');
}
