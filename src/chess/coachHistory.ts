export interface CoachTurn {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: string;
  source?: string;
  createdAt?: string;
}

export interface CoachExchange {
  id: string;
  sequenceNumber: number;
  question: string | null;
  questionAt?: string;
  mode?: string;
  answer: string;
  answerAt?: string;
}

export interface CoachHistoryGroup {
  key: string;
  label: string;
  recencyStart: number;
  recencyEnd: number;
  items: CoachExchange[];
}

/**
 * Pairs flat chronological user/assistant turns into completed Q&A exchanges.
 * Incomplete (unanswered) user prompts are never turned into completed exchanges.
 */
export function pairCoachMessages(messages: CoachTurn[]): CoachExchange[] {
  const exchanges: CoachExchange[] = [];
  let pendingUser: CoachTurn | null = null;

  for (let idx = 0; idx < messages.length; idx++) {
    const msg = messages[idx];
    if (!msg || typeof msg.content !== 'string') continue;

    if (msg.role === 'user') {
      const trimmed = msg.content.trim();
      if (trimmed.length > 0) {
        pendingUser = { ...msg, content: trimmed };
      }
      continue;
    }

    if (msg.role === 'assistant') {
      const trimmedAnswer = msg.content.trim();
      if (!trimmedAnswer) continue;

      const seq = exchanges.length + 1;
      const stableId =
        msg.id ||
        `ex-${seq}-${pendingUser?.createdAt || 'q'}-${msg.createdAt || idx}`;

      exchanges.push({
        id: stableId,
        sequenceNumber: seq,
        question: pendingUser?.content ?? null,
        questionAt: pendingUser?.createdAt,
        mode: pendingUser?.mode || msg.mode,
        answer: trimmedAnswer,
        answerAt: msg.createdAt,
      });
      pendingUser = null;
    }
  }

  return exchanges;
}

/**
 * Separates the single most recent completed AI response from older archived
 * responses, then groups archived responses in pairs (2 per dropdown), newest
 * archived group first, while preserving original chronological order within each group.
 */
export function organizeCoachHistory(exchanges: CoachExchange[]): {
  latest: CoachExchange | null;
  archivedCount: number;
  groups: CoachHistoryGroup[];
} {
  if (exchanges.length === 0) {
    return { latest: null, archivedCount: 0, groups: [] };
  }

  const latest = exchanges[exchanges.length - 1];
  const archived = exchanges.slice(0, exchanges.length - 1);
  const groups: CoachHistoryGroup[] = [];

  let cursor = archived.length;
  let recencyCursor = 1;

  while (cursor > 0) {
    const start = Math.max(0, cursor - 2);
    // Slice preserves chronological order inside the group (older item first, newer item second)
    const items = archived.slice(start, cursor);
    const recencyStart = recencyCursor;
    const recencyEnd = recencyCursor + items.length - 1;

    const label =
      items.length === 1
        ? `Previous Response ${recencyStart}`
        : `Previous Responses ${recencyStart}–${recencyEnd}`;

    groups.push({
      key: `group:${items.map((item) => item.id).join('|')}`,
      label,
      recencyStart,
      recencyEnd,
      items,
    });

    cursor = start;
    recencyCursor += items.length;
  }

  return {
    latest,
    archivedCount: archived.length,
    groups,
  };
}

export function formatQuestionPreview(question: string | null, maxLen = 58): string {
  if (!question) return 'Position coaching note';
  const compact = question.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1).trimEnd()}…`;
}
