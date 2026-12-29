import React, { useEffect, useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { MiniChessPreview } from '../MiniChessPreview.tsx';
import type { BoardThemeId, PieceStyleId, TutorialLesson } from '../../../chess/types.ts';

interface AdminTutorialsTabProps {
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  onNotify: (msg: string) => void;
}

const EMPTY_TUT: Omit<TutorialLesson, 'id' | 'updatedAt'> = {
  title: '',
  category: 'Foundations',
  difficulty: 'Beginner',
  orderIndex: 1,
  durationMinutes: 6,
  fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  contentMd: '',
  quizQuestion: '',
  quizOptions: ['Option A', 'Option B', 'Option C', 'Option D'],
  quizAnswer: 'Option A',
  prerequisiteId: null,
  published: true,
  scheduledAt: null,
  rewardPoints: 100,
};

export const AdminTutorialsTab: React.FC<AdminTutorialsTabProps> = ({ boardTheme, pieceStyle, onNotify }) => {
  const [tutorials, setTutorials] = useState<TutorialLesson[]>([]);
  const [editing, setEditing] = useState<(Omit<TutorialLesson, 'id' | 'updatedAt'> & { id?: string }) | null>(null);
  const [optsText, setOptsText] = useState('');

  const load = async () => {
    try {
      const res = await academyApi.adminTutorials();
      setTutorials(res.tutorials);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load tutorials.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openEditor = (t?: TutorialLesson) => {
    if (t) {
      setEditing({ ...t });
      setOptsText(t.quizOptions.join('\n'));
    } else {
      const fresh = { ...EMPTY_TUT, orderIndex: tutorials.length + 1 };
      setEditing(fresh);
      setOptsText(fresh.quizOptions.join('\n'));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const quizOptions = optsText.split('\n').map((s) => s.trim()).filter(Boolean);
    const payload = { ...editing, quizOptions };
    try {
      if (editing.id) {
        await academyApi.adminUpdateTutorial(editing.id, payload);
        onNotify('Updated tutorial.');
      } else {
        await academyApi.adminCreateTutorial(payload);
        onNotify('Created tutorial.');
      }
      setEditing(null);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save tutorial.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Tutorial &amp; Lesson CMS</h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Create, reorder, duplicate, and schedule chess tutorials with board previews and quizzes.</p>
        </div>
        <button
          type="button"
          onClick={() => openEditor()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827]"
        >
          <Plus className="h-3.5 w-3.5" /> New Tutorial
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {tutorials.map((t) => (
          <div key={t.id} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
            <MiniChessPreview fen={t.fen} boardTheme={boardTheme} pieceStyle={pieceStyle} className="w-20 h-20" />
            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 tabular-nums">#{t.orderIndex} · {t.category} · {t.difficulty}</span>
                  <span className={`text-[11px] font-semibold ${t.published ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-slate-400'}`}>
                    {t.published ? 'Published' : 'Draft'}
                  </span>
                </div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC] truncate">{t.title}</h4>
                <p className="text-[11px] text-amber-600 dark:text-[#E5B85C] tabular-nums">+{t.rewardPoints} pts · {t.durationMinutes}m</p>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => openEditor(t)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-[#F8FAFC]"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await academyApi.adminDuplicateTutorial(t.id);
                    onNotify('Duplicated tutorial as draft.');
                    await load();
                  }}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#182235]"
                  aria-label="Duplicate"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await academyApi.adminDeleteTutorial(t.id);
                    onNotify('Deleted tutorial.');
                    await load();
                  }}
                  className="rounded-lg p-1 text-red-500 hover:bg-red-500/10"
                  aria-label="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3 text-xs dark:border-[#2C3E57] dark:bg-[#182235]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                {editing.id ? 'Edit Tutorial' : 'New Tutorial'}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} required placeholder="Tutorial title" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:col-span-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              <input value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} placeholder="Category" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              <select value={editing.difficulty} onChange={(e) => setEditing({ ...editing, difficulty: e.target.value as TutorialLesson['difficulty'] })} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
              <input type="number" value={editing.orderIndex} onChange={(e) => setEditing({ ...editing, orderIndex: Number(e.target.value) })} placeholder="Order" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              <input type="number" value={editing.rewardPoints} onChange={(e) => setEditing({ ...editing, rewardPoints: Number(e.target.value) })} placeholder="Reward points" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            </div>
            <div className="flex items-center gap-3">
              <MiniChessPreview fen={editing.fen} boardTheme={boardTheme} pieceStyle={pieceStyle} className="w-16 h-16" />
              <input value={editing.fen} onChange={(e) => setEditing({ ...editing, fen: e.target.value })} placeholder="Board FEN" className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            </div>
            <textarea value={editing.contentMd} onChange={(e) => setEditing({ ...editing, contentMd: e.target.value })} required rows={3} placeholder="Lesson explanation..." className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input value={editing.quizQuestion} onChange={(e) => setEditing({ ...editing, quizQuestion: e.target.value })} required placeholder="Quiz question" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <textarea value={optsText} onChange={(e) => setOptsText(e.target.value)} rows={3} placeholder="Quiz options (one per line)" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input value={editing.quizAnswer} onChange={(e) => setEditing({ ...editing, quizAnswer: e.target.value })} required placeholder="Exact correct quiz answer" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={editing.published} onChange={(e) => setEditing({ ...editing, published: e.target.checked })} /> Published
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
              <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 text-slate-500">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#E5B85C] px-4 py-1.5 font-semibold text-[#101827]">Save Tutorial</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
