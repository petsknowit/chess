import React, { useState } from 'react';
import { Bot, Send, Sparkles, AlertCircle } from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import type { CoachMessage } from '../../chess/types.ts';

interface CoachPanelProps {
  fen: string;
  moves: string[];
  legalMoves: string[];
  openingName?: string;
  evalCp?: number;
  bestMove?: string | null;
}

const QUICK_PROMPTS = [
  'Why is this move important?',
  'What happens if I move my knight?',
  'What should I do after this opening?',
  'How do I avoid mistakes here?',
];

export const CoachPanel: React.FC<CoachPanelProps> = ({
  fen,
  moves,
  legalMoves,
  openingName,
  evalCp,
  bestMove,
}) => {
  const [messages, setMessages] = useState<CoachMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Ask any question about the current board position. I receive the live FEN, move history, legal moves, and engine evaluation so advice stays grounded in what is actually on the board.',
      source: 'engine_grounded',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;
    setError(null);
    setInput('');
    const userMsg: CoachMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: q,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);
    try {
      const res = await academyApi.askCoach({
        question: q,
        fen,
        moves,
        openingName,
        evalCp,
        bestMove,
        legalMoves,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          source: 'gemini',
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Coach right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700/60">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#C6922B] dark:text-[#E5B85C]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">AI Chess Coach</h3>
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
          {typeof evalCp === 'number' ? `Eval ${evalCp >= 0 ? '+' : ''}${(evalCp / 100).toFixed(2)}` : 'Live FEN'}
        </span>
      </div>

      <div className="flex max-h-64 flex-col gap-2.5 overflow-y-auto p-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
              m.role === 'user'
                ? 'ml-6 bg-[#101827] text-[#F8FAFC] dark:bg-[#E5B85C] dark:text-[#101827]'
                : 'mr-4 border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]'
            }`}
          >
            {m.role === 'assistant' && m.source === 'gemini' && (
              <div className="mb-1 flex items-center gap-1 text-[10px] font-medium text-[#C6922B] dark:text-[#E5B85C]">
                <Sparkles className="h-3 w-3" /> Coach Insight
              </div>
            )}
            <div className="whitespace-pre-wrap">{m.content}</div>
          </div>
        ))}
        {loading && (
          <div className="mr-8 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]">
            Analyzing position...
          </div>
        )}
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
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
            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 transition hover:border-[#E5B85C] hover:text-slate-950 disabled:opacity-50 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#AAB7C9] dark:hover:text-white"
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
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#E5B85C] text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-40"
          aria-label="Send coach question"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
