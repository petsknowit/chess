import { Chess } from 'chess.js';

export type GameEndCondition =
  | 'checkmate'
  | 'stalemate'
  | 'resignation'
  | 'draw_agreement'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'insufficient_material'
  | 'automatic_draw'
  | 'timeout';

export interface ExplicitGameTermination {
  type: GameEndCondition;
  winner?: 'w' | 'b';
  reason?: string;
}

export interface GameEndResult {
  isEnded: boolean;
  condition: GameEndCondition | null;
  reason: string;
  winner: 'w' | 'b' | 'draw' | null;
}

export interface EndedGameCoachEventDetail {
  gameSessionId: string;
  condition: GameEndCondition;
  reason: string;
}

export const ENDED_GAME_EVENT_NAME = 'gambit:game-ended';
const LIVE_COACH_PREFIX = 'gambit_live_game_coach_v1:';
const ENDED_IDS_STORAGE_KEY = 'gambit_ended_game_ids_v1';
const LEGACY_LIVE_COACH_KEYS = [
  'gambit_coach_panel_v1:practice_arena',
  'gambit_coach_panel_v1:custom_opening',
  'gambit_coach_panel_v1:new_coaching_session',
];

export function createGameSessionId(prefix = 'game'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getLiveGameCoachStorageKey(gameSessionId: string): string {
  const cleanId = gameSessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${LIVE_COACH_PREFIX}${cleanId}`;
}

/**
 * Detects all official chess game-ending conditions (checkmate, stalemate,
 * resignation, draw by agreement, threefold repetition, fifty-move rule,
 * insufficient material, timeout, and any other automatic draw condition).
 */
export function detectChessGameEnd(
  game: Chess,
  explicitTermination?: ExplicitGameTermination | null
): GameEndResult {
  if (explicitTermination) {
    const defaultReason: Record<GameEndCondition, string> = {
      checkmate: 'Checkmate',
      stalemate: 'Stalemate (Draw)',
      resignation: 'Resignation',
      draw_agreement: 'Draw by agreement',
      threefold_repetition: 'Threefold repetition (Draw)',
      fifty_move_rule: 'Fifty-move rule (Draw)',
      insufficient_material: 'Insufficient material (Draw)',
      automatic_draw: 'Automatic draw',
      timeout: 'Time expired',
    };
    const winner =
      explicitTermination.type === 'resignation' ||
      explicitTermination.type === 'timeout' ||
      explicitTermination.type === 'checkmate'
        ? explicitTermination.winner ?? null
        : 'draw';

    return {
      isEnded: true,
      condition: explicitTermination.type,
      reason: explicitTermination.reason || defaultReason[explicitTermination.type],
      winner,
    };
  }

  if (game.isCheckmate()) {
    const winner: 'w' | 'b' = game.turn() === 'w' ? 'b' : 'w';
    return {
      isEnded: true,
      condition: 'checkmate',
      reason: 'Checkmate',
      winner,
    };
  }

  if (game.isStalemate()) {
    return {
      isEnded: true,
      condition: 'stalemate',
      reason: 'Stalemate (Draw)',
      winner: 'draw',
    };
  }

  if (game.isInsufficientMaterial()) {
    return {
      isEnded: true,
      condition: 'insufficient_material',
      reason: 'Insufficient material (Draw)',
      winner: 'draw',
    };
  }

  if (game.isThreefoldRepetition()) {
    return {
      isEnded: true,
      condition: 'threefold_repetition',
      reason: 'Threefold repetition (Draw)',
      winner: 'draw',
    };
  }

  if (typeof game.isDrawByFiftyMoves === 'function' && game.isDrawByFiftyMoves()) {
    return {
      isEnded: true,
      condition: 'fifty_move_rule',
      reason: 'Fifty-move rule (Draw)',
      winner: 'draw',
    };
  }

  if (game.isDraw()) {
    return {
      isEnded: true,
      condition: 'automatic_draw',
      reason: 'Fifty-move rule / Automatic draw',
      winner: 'draw',
    };
  }

  if (game.isGameOver()) {
    return {
      isEnded: true,
      condition: 'automatic_draw',
      reason: 'Game completed',
      winner: 'draw',
    };
  }

  return {
    isEnded: false,
    condition: null,
    reason: '',
    winner: null,
  };
}

function readEndedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ENDED_IDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function isGameSessionEnded(gameSessionId?: string | null): boolean {
  if (!gameSessionId) return false;
  return readEndedIds().includes(gameSessionId);
}

/**
 * Clears ONLY temporary game-specific AI Coach cache associated with an ended game
 * and notifies active Coach views so pending requests are cancelled and UI resets.
 * Never touches unrelated general coach chats, opening lesson threads, or official game records.
 */
export function clearEndedGameCoachData(
  gameSessionId: string,
  condition: GameEndCondition,
  reason = ''
): void {
  if (!gameSessionId || typeof window === 'undefined') return;

  try {
    const existing = readEndedIds();
    if (!existing.includes(gameSessionId)) {
      const next = [gameSessionId, ...existing].slice(0, 40);
      window.localStorage.setItem(ENDED_IDS_STORAGE_KEY, JSON.stringify(next));
    }

    window.localStorage.removeItem(getLiveGameCoachStorageKey(gameSessionId));
    for (const legacyKey of LEGACY_LIVE_COACH_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
  } catch {
    // ignore storage quota errors gracefully
  }

  window.dispatchEvent(
    new CustomEvent<EndedGameCoachEventDetail>(ENDED_GAME_EVENT_NAME, {
      detail: { gameSessionId, condition, reason },
    })
  );
}
