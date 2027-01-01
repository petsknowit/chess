import React from 'react';

interface CoachFormattedTextProps {
  text: string;
  isCartoon?: boolean;
  compact?: boolean;
}

const CHESS_NOTATION_OR_EVAL_RE =
  /^(?:[+-]\d+(?:\.\d+)?|(?:\d+\.{1,3}\s*)?(?:\.{3})?(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[a-h][1-8])[!?]*)$/;

function isChessNotationToken(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 16) return false;
  return CHESS_NOTATION_OR_EVAL_RE.test(trimmed);
}

function renderInlineTokens(
  input: string,
  isCartoon: boolean,
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Match **bold**, `code/notation`, or *italic*
  const tokenRe = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(input.slice(lastIndex, match.index));
    }

    const raw = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (raw.startsWith('**') && raw.endsWith('**')) {
      const inner = raw.slice(2, -2);
      if (isChessNotationToken(inner) && !inner.includes('`')) {
        nodes.push(
          <span
            key={key}
            className={`mx-0.5 inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[0.9em] font-bold leading-none tabular-nums ${
              isCartoon
                ? 'border-pink-300/70 bg-pink-500/15 text-pink-700 dark:border-pink-400/40 dark:bg-pink-500/20 dark:text-pink-200'
                : 'border-[#E5B85C]/40 bg-[#E5B85C]/15 text-[#8A5D0A] dark:border-[#E5B85C]/35 dark:bg-[#E5B85C]/15 dark:text-[#F5D27D]'
            }`}
          >
            {inner.trim()}
          </span>
        );
      } else {
        nodes.push(
          <strong key={key} className="font-semibold text-slate-950 dark:text-white">
            {renderInlineTokens(inner, isCartoon, `${key}-b`)}
          </strong>
        );
      }
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      const inner = raw.slice(1, -1);
      nodes.push(
        <span
          key={key}
          className={`mx-0.5 inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[0.9em] font-bold leading-none tabular-nums ${
            isCartoon
              ? 'border-violet-300/70 bg-violet-500/12 text-violet-800 dark:border-violet-400/40 dark:bg-violet-500/25 dark:text-violet-100'
              : 'border-slate-300/80 bg-slate-100 text-slate-900 dark:border-[#E5B85C]/30 dark:bg-[#101827] dark:text-[#F5D27D]'
          }`}
        >
          {inner}
        </span>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      const inner = raw.slice(1, -1);
      nodes.push(
        <em key={key} className="italic text-slate-700 dark:text-slate-200">
          {renderInlineTokens(inner, isCartoon, `${key}-i`)}
        </em>
      );
    } else {
      nodes.push(raw);
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push(input.slice(lastIndex));
  }

  return nodes;
}

type Block =
  | { type: 'heading'; text: string }
  | { type: 'ordered'; items: { num: string; text: string }[] }
  | { type: 'unordered'; items: string[] }
  | { type: 'callout'; text: string }
  | { type: 'paragraph'; text: string };

const CALLOUT_PREFIX_RE =
  /^(?:\*\*)?(?:Suggested(?:\s+next)?\s+move|Recommended(?:\s+move)?|Best\s+move|Next\s+move|Key\s+takeaway|Coach\s+tip)\s*:/i;

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line || /^-{3,}$/.test(line)) {
      i++;
      continue;
    }

    // Markdown Heading (# .. ####)
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', text: headingMatch[1].replace(/\*\*/g, '').trim() });
      i++;
      continue;
    }

    // Numbered List
    const ordMatch = line.match(/^(\d+)\.\s+(.+)$/);
    if (ordMatch) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^(\d+)\.\s+(.+)$/);
        if (!m) break;
        items.push({ num: m[1], text: m[2] });
        i++;
      }
      blocks.push({ type: 'ordered', items });
      continue;
    }

    // Bullet List (-, *, •)
    const unordMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (unordMatch) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^(?:[-*•])\s+(.+)$/);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push({ type: 'unordered', items });
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^#{1,4}\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        /^(?:[-*•])\s+/.test(cur) ||
        /^-{3,}$/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    const paraText = paraLines.join(' ');
    if (paraText) {
      if (CALLOUT_PREFIX_RE.test(paraText)) {
        blocks.push({ type: 'callout', text: paraText });
      } else {
        blocks.push({ type: 'paragraph', text: paraText });
      }
    }
  }

  return blocks;
}

export const CoachFormattedText: React.FC<CoachFormattedTextProps> = ({
  text,
  isCartoon = false,
  compact = false,
}) => {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);
  const bodyTextClass = compact
    ? 'text-[13px] leading-[1.6] text-slate-700 dark:text-slate-200'
    : 'text-[13.5px] sm:text-[14px] leading-[1.65] text-slate-700 dark:text-slate-200';

  return (
    <div className="space-y-2.5">
      {blocks.map((block, bIdx) => {
        if (block.type === 'heading') {
          return (
            <div key={`h-${bIdx}`} className="flex items-center gap-2 pt-1.5 first:pt-0">
              <span
                className={`h-3.5 w-1 shrink-0 rounded-full ${
                  isCartoon
                    ? 'bg-gradient-to-b from-pink-500 to-violet-500'
                    : 'bg-[#E5B85C]'
                }`}
                aria-hidden="true"
              />
              <h4 className="font-display text-[13px] font-bold tracking-tight text-slate-950 sm:text-sm dark:text-white">
                {block.text}
              </h4>
            </div>
          );
        }

        if (block.type === 'ordered') {
          return (
            <ol key={`ol-${bIdx}`} className="space-y-1.5">
              {block.items.map((item, idx) => (
                <li
                  key={`oli-${idx}`}
                  className={`flex items-start gap-2.5 rounded-xl border px-2.5 py-2 ${
                    isCartoon
                      ? 'border-violet-200/70 bg-violet-50/55 dark:border-violet-500/25 dark:bg-[#171436]/80'
                      : 'border-slate-200/80 bg-slate-50/85 dark:border-slate-700/50 dark:bg-[#131C2D]'
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold tabular-nums ${
                      isCartoon
                        ? 'bg-violet-600/15 text-violet-700 dark:bg-pink-500/20 dark:text-pink-200'
                        : 'bg-[#E5B85C]/20 text-[#8A5D0A] dark:bg-[#E5B85C]/20 dark:text-[#E5B85C]'
                    }`}
                  >
                    {item.num}
                  </span>
                  <div className={`min-w-0 flex-1 ${bodyTextClass}`}>
                    {renderInlineTokens(item.text, isCartoon, `ol-${bIdx}-${idx}`)}
                  </div>
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'unordered') {
          return (
            <ul key={`ul-${bIdx}`} className="space-y-1.5 pl-0.5">
              {block.items.map((item, idx) => (
                <li key={`uli-${idx}`} className="flex items-start gap-2">
                  <span
                    className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                      isCartoon ? 'bg-pink-500 dark:bg-pink-300' : 'bg-[#C6922B] dark:bg-[#E5B85C]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className={`min-w-0 flex-1 ${bodyTextClass}`}>
                    {renderInlineTokens(item, isCartoon, `ul-${bIdx}-${idx}`)}
                  </div>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'callout') {
          return (
            <div
              key={`c-${bIdx}`}
              className={`rounded-xl border px-3 py-2.5 ${bodyTextClass} ${
                isCartoon
                  ? 'border-pink-300/75 bg-gradient-to-r from-violet-500/10 to-pink-500/10 dark:border-pink-400/35 dark:from-violet-500/15 dark:to-pink-500/15'
                  : 'border-[#E5B85C]/45 bg-[#E5B85C]/10 dark:border-[#E5B85C]/35 dark:bg-[#E5B85C]/10'
              }`}
            >
              {renderInlineTokens(block.text, isCartoon, `c-${bIdx}`)}
            </div>
          );
        }

        return (
          <p key={`p-${bIdx}`} className={bodyTextClass}>
            {renderInlineTokens(block.text, isCartoon, `p-${bIdx}`)}
          </p>
        );
      })}
    </div>
  );
};
