import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Send, AlertCircle, RotateCcw } from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { pairCoachMessages, type CoachTurn } from '../../chess/coachHistory.ts';
import {
  ENDED_GAME_EVENT_NAME,
  getLiveGameCoachStorageKey,
  isGameSessionEnded,
  type EndedGameCoachEventDetail,
} from '../../chess/gameEndDetector.ts';
import { CoachHistoryDisplay } from './CoachHistoryDisplay.tsx';

interface CoachPanelProps {
  fen: string;
  moves: string[];
  legalMoves: string[];
  openingName?: string;
  evalCp?: number;
  bestMove?: string | null;
  gameSessionId?: string;
  isLiveGame?: boolean;
  isGameEnded?: boolean;
  endedNotice?: string | null;
}

const QUICK_PROMPTS = [
  'Why is this move important?',
  'What happens if I move my knight?',
  'What should I do after this opening?',
  'How do I avoid mistakes here?',
];

function getLessonStorageKey(openingName?: string): string {
  const scope = (openingName || 'general')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
  return `gambit_coach_panel_v1:lesson:${scope || 'general'}`;
}

function getLegacyLessonStorageKey(openingName?: string): string {
  const scope = (openingName || 'general')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
  return `gambit_coach_panel_v1:${scope || 'general'}`;
}

function readStoredTurns(storageKey: string, fallbackKey?: string): CoachTurn[] {
  try {
    let raw = window.localStorage.getItem(storageKey);
    if (!raw && fallbackKey) {
      raw = window.localStorage.getItem(fallbackKey);
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CoachTurn =>
        Boolean(item) &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0
    );
  } catch {
    return [];
  }
}

function writeStoredTurns(storageKey: string, turns: CoachTurn[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(turns));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export const CoachPanel: React.FC<CoachPanelProps> = ({
  fen,
  moves,
  legalMoves,
  openingName,
  evalCp,
  bestMove,
  gameSessionId,
  isLiveGame = false,
  isGameEnded = false,
  endedNotice = null,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';

  const storageKey = useMemo(() => {
    if (isLiveGame && gameSessionId) {
      return getLiveGameCoachStorageKey(gameSessionId);
    }
    return getLessonStorageKey(openingName);
  }, [isLiveGame, gameSessionId, openingName]);

  const fallbackKey = useMemo(
    () => (isLiveGame ? undefined : getLegacyLessonStorageKey(openingName)),
    [isLiveGame, openingName]
  );

  const [turns, setTurns] = useState<CoachTurn[]>(() => {
    if (isLiveGame && gameSessionId && (isGameEnded || isGameSessionEnded(gameSessionId))) {
      return [];
    }
    return readStoredTurns(storageKey, fallbackKey);
  });
  const [input, setInput] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestGenRef = useRef<number>(0);

  const resetCoachPanelState = useCallback(() => {
    requestGenRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setTurns([]);
    setPendingQuestion(null);
    setLoading(false);
    setError(null);
    setInput('');
    if (isLiveGame && gameSessionId) {
      try {
        window.localStorage.removeItem(getLiveGameCoachStorageKey(gameSessionId));
      } catch {
        // ignore storage errors
      }
    }
  }, [isLiveGame, gameSessionId]);

  useEffect(() => {
    if (isLiveGame && gameSessionId && (isGameEnded || isGameSessionEnded(gameSessionId))) {
      resetCoachPanelState();
      return;
    }
    setTurns(readStoredTurns(storageKey, fallbackKey));
    setPendingQuestion(null);
    setError(null);
  }, [storageKey, fallbackKey, isLiveGame, gameSessionId, isGameEnded, resetCoachPanelState]);

  useEffect(() => {
    if (!isLiveGame) return;
    const onEnded = (event: Event) => {
      const detail = (event as CustomEvent<EndedGameCoachEventDetail>).detail;
      if (!gameSessionId || !detail?.gameSessionId || detail.gameSessionId === gameSessionId) {
        resetCoachPanelState();
      }
    };
    window.addEventListener(ENDED_GAME_EVENT_NAME, onEnded);
    return () => {
      window.removeEventListener(ENDED_GAME_EVENT_NAME, onEnded);
    };
  }, [isLiveGame, gameSessionId, resetCoachPanelState]);

  useEffect(() => {
    return () => {
      requestGenRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const exchanges = useMemo(() => pairCoachMessages(turns), [turns]);

  const ask = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    const myGen = ++requestGenRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setError(null);
    setInput('');
    setPendingQuestion(q);
    setLoading(true);
    try {
      const historyContext = turns
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await academyApi.askCoach(
        {
          question: q,
          fen,
          moves,
          openingName,
          evalCp,
          bestMove,
          legalMoves,
          history: historyContext,
        },
        controller.signal
      );

      if (myGen !== requestGenRef.current || controller.signal.aborted) {
        return;
      }

      const answer = res.answer?.trim();
      if (!answer) {
        throw new Error('The AI Coach returned an empty response. Please try again.');
      }

      const now = new Date().toISOString();
      const userTurn: CoachTurn = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: q,
        createdAt: now,
      };
      const coachTurn: CoachTurn = {
        id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: answer,
        source: 'gemini',
        createdAt: now,
      };

      setTurns((prev) => {
        const next = [...prev, userTurn, coachTurn];
        writeStoredTurns(storageKey, next);
        return next;
      });
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError') ||
        myGen !== requestGenRef.current
      ) {
        return;
      }
      setInput(q);
      setError(err instanceof Error ? err.message : 'Unable to reach AI Coach right now.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (myGen === requestGenRef.current) {
        setPendingQuestion(null);
        setLoading(false);
      }
    }
  };

  return (
    <div
      className={`flex w-full min-w-0 flex-col overflow-hidden transition-colors ${
        isCartoon
          ? 'rounded-2xl border-2 border-violet-200/80 bg-white shadow-sm dark:border-violet-500/35 dark:bg-[#1E1B42]'
          : 'rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700/60">
        <div className="flex min-w-0 items-center gap-2">
          <Bot className={`h-4 w-4 shrink-0 ${isCartoon ? 'text-pink-500 dark:text-pink-300' : 'text-[#C6922B] dark:text-[#E5B85C]'}`} />
          <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">AI Chess Coach</h3>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
          {typeof evalCp === 'number' ? `Eval ${evalCp >= 0 ? '+' : ''}${(evalCp / 100).toFixed(2)}` : isLiveGame && isGameEnded ? 'Ready' : 'Live FEN'}
        </span>
      </div>

      <div className="p-3 sm:p-4">
        {endedNotice && (
          <div className="mb-2.5 flex items-center gap-2 rounded-lg border border-emerald-300/60 bg-emerald-50/80 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-200">
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>{endedNotice}</span>
          </div>
        )}

        <CoachHistoryDisplay
          compact
          exchanges={exchanges}
          pendingQuestion={loading ? pendingQuestion : null}
          loadingLabel="Analyzing position..."
          sessionKey={storageKey}
          emptyState={
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
                isCartoon
                  ? 'border-violet-200 bg-violet-50/50 text-slate-700 dark:border-violet-500/30 dark:bg-[#171436] dark:text-slate-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]'
              }`}
            >
              Ask any question about the current board position. I receive the live FEN, move history, legal moves, and engine evaluation so advice stays grounded in what is actually on the board.
            </div>
          }
        />

        {error && (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-slate-200 px-3 py-2 dark:border-slate-700/60">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => ask(q)}
            className={`rounded-md border px-2 py-1 text-[11px] transition disabled:opacity-50 ${
              isCartoon
                ? 'border-violet-200 bg-violet-50/60 text-violet-900 hover:border-pink-300 dark:border-violet-500/35 dark:bg-[#171436] dark:text-violet-100'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#E5B85C] hover:text-slate-950 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#AAB7C9] dark:hover:text-white'
            }`}
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-700/60"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about a threat, plan, or move..."
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-600/60 dark:bg-[#101827] dark:text-[#F8FAFC] dark:placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E5B85C] text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-40"
          aria-label="Send coach question"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
