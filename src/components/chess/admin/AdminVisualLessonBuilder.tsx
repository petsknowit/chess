import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  GitBranch,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  AlertTriangle,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { InteractiveLessonBoard, type BoardPieceMap } from '../InteractiveLessonBoard.tsx';
import type { BoardArrow, BoardPreferences } from '../../../chess/types.ts';
import type { PieceType } from '../../../chess/beginnerCurriculum.ts';

interface LessonVariation {
  label: string;
  movesSan: string[];
  note: string;
}

interface LessonStep {
  id: string;
  moveSan: string;
  fen: string;
  title: string;
  explanation: string;
  arrowFrom?: string;
  arrowTo?: string;
  highlightSquares?: string[];
  variations: LessonVariation[];
}

interface LessonQuiz {
  question: string;
  options: string[];
  answer: string;
}

interface SavedStudioLesson {
  id: string;
  title: string;
  category: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  starting_fen: string;
  summary: string;
  steps_json: string;
  quiz_json: string;
  status: 'draft' | 'pending_approval' | 'published';
  ai_generated: number;
  reward_points: number;
  engagement_views: number;
  engagement_completions: number;
}

interface AdminVisualLessonBuilderProps {
  preferences: BoardPreferences;
  initialFen?: string | null;
  onNotify: (msg: string) => void;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function fenToPieces(fen: string): BoardPieceMap {
  try {
    const chess = new Chess(fen);
    const map: BoardPieceMap = {};
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    chess.board().forEach((row, r) =>
      row.forEach((sq, f) => {
        if (sq) map[`${files[f]}${8 - r}`] = { type: sq.type as PieceType, color: sq.color };
      })
    );
    return map;
  } catch {
    return {};
  }
}

export const AdminVisualLessonBuilder: React.FC<AdminVisualLessonBuilderProps> = ({
  preferences,
  initialFen,
  onNotify,
}) => {
  const [lessons, setLessons] = useState<SavedStudioLesson[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('New Interactive Lesson');
  const [category, setCategory] = useState('Openings');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [startingFen, setStartingFen] = useState(initialFen || START_FEN);
  const [summary, setSummary] = useState('');
  const [rewardPoints, setRewardPoints] = useState(50);
  const [steps, setSteps] = useState<LessonStep[]>([]);
  const [activeStepIdx, setActiveStepIdx] = useState(-1); // -1 = starting position
  const [quiz, setQuiz] = useState<LessonQuiz[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [validationMsg, setValidationMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [explaining, setExplaining] = useState(false);

  // Variation builder draft
  const [varLabel, setVarLabel] = useState('');
  const [varMoves, setVarMoves] = useState('');
  const [varNote, setVarNote] = useState('');

  // Quiz draft
  const [qPrompt, setQPrompt] = useState('');
  const [qOpts, setQOpts] = useState('');
  const [qAns, setQAns] = useState('');

  const loadLessons = async () => {
    try {
      const res = await academyApi.adminStudioLessons();
      setLessons(res.lessons as unknown as SavedStudioLesson[]);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadLessons();
  }, []);

  useEffect(() => {
    if (initialFen) {
      setStartingFen(initialFen);
      setSteps([]);
      setActiveStepIdx(-1);
      setEditingId(null);
      setTitle('Position Lesson');
      onNotify('Loaded position into Visual Lesson Builder.');
    }
  }, [initialFen]);

  const currentFen = activeStepIdx >= 0 && steps[activeStepIdx] ? steps[activeStepIdx].fen : startingFen;
  const activeStep = activeStepIdx >= 0 ? steps[activeStepIdx] : null;
  const pieces = fenToPieces(currentFen);

  const arrows: BoardArrow[] =
    activeStep?.arrowFrom && activeStep?.arrowTo
      ? [{ from: activeStep.arrowFrom, to: activeStep.arrowTo, color: '#E5B85C' }]
      : [];

  const handleBoardMove = (from: string, to: string) => {
    if (previewMode) return;
    try {
      const chess = new Chess(currentFen);
      const moved = chess.move({ from, to, promotion: 'q' });
      if (!moved) {
        onNotify(`Illegal move (${from} → ${to}).`);
        return;
      }
      const baseSteps = steps.slice(0, activeStepIdx + 1);
      const newStep: LessonStep = {
        id: `st_${Date.now().toString(36)}`,
        moveSan: moved.san,
        fen: chess.fen(),
        title: `Move ${baseSteps.length + 1}: ${moved.san}`,
        explanation: '',
        arrowFrom: moved.from,
        arrowTo: moved.to,
        highlightSquares: [moved.to],
        variations: [],
      };
      const next = [...baseSteps, newStep];
      setSteps(next);
      setActiveStepIdx(next.length - 1);
      setValidationMsg({ ok: true, text: `Recorded legal move ${moved.san}.` });
    } catch {
      onNotify('Invalid move for the current turn.');
    }
  };

  const handleAiExplainStep = async () => {
    if (!activeStep) return;
    const prevFen = activeStepIdx > 0 ? steps[activeStepIdx - 1].fen : startingFen;
    setExplaining(true);
    try {
      const res = await academyApi.adminAiExplainMove(prevFen, activeStep.moveSan);
      setSteps((prev) =>
        prev.map((s, i) => (i === activeStepIdx ? { ...s, explanation: res.explanation } : s))
      );
      onNotify(`Generated explanation for ${res.validatedMove}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to generate explanation.');
    } finally {
      setExplaining(false);
    }
  };

  const handleValidateAll = async () => {
    try {
      const res = await academyApi.adminValidateMoves(
        startingFen,
        steps.map((s) => s.moveSan)
      );
      setValidationMsg({
        ok: res.valid,
        text: res.valid
          ? `All ${res.validatedMoves.length} moves verified legal by chess.js!`
          : res.error || 'Move validation failed.',
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Validation failed.');
    }
  };

  const handleSave = async (status: 'draft' | 'published') => {
    try {
      const res = await academyApi.adminSaveStudioLesson({
        id: editingId || undefined,
        title,
        category,
        difficulty,
        startingFen,
        summary,
        steps,
        quiz,
        status,
        rewardPoints,
      });
      setEditingId(res.id);
      onNotify(status === 'published' ? 'Interactive lesson published!' : 'Lesson saved as draft.');
      await loadLessons();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const loadExistingLesson = (l: SavedStudioLesson) => {
    setEditingId(l.id);
    setTitle(l.title);
    setCategory(l.category);
    setDifficulty(l.difficulty);
    setStartingFen(l.starting_fen);
    setSummary(l.summary);
    setRewardPoints(l.reward_points || 40);
    try {
      const parsedSteps = JSON.parse(l.steps_json) as LessonStep[];
      setSteps(parsedSteps);
      setActiveStepIdx(parsedSteps.length > 0 ? 0 : -1);
    } catch {
      setSteps([]);
      setActiveStepIdx(-1);
    }
    try {
      setQuiz(JSON.parse(l.quiz_json) as LessonQuiz[]);
    } catch {
      setQuiz([]);
    }
    setPreviewMode(false);
    setValidationMsg(null);
  };

  const handleAddVariation = () => {
    if (!activeStep || !varLabel.trim() || !varMoves.trim()) return;
    const movesArr = varMoves.split(/[\s,]+/).filter(Boolean);
    setSteps((prev) =>
      prev.map((s, i) =>
        i === activeStepIdx
          ? { ...s, variations: [...(s.variations || []), { label: varLabel.trim(), movesSan: movesArr, note: varNote.trim() }] }
          : s
      )
    );
    setVarLabel('');
    setVarMoves('');
    setVarNote('');
    onNotify('Added branching variation.');
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Visual Chess Lesson Builder</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Click or drag pieces directly on the board to build interactive, engine-validated lessons without writing any code.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleValidateAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Validate Moves
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              previewMode
                ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-amber-700 dark:text-[#E5B85C]'
                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" /> {previewMode ? 'Exit Preview' : 'Preview'}
          </button>
          <button
            type="button"
            onClick={() => void handleSave('draft')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <Save className="h-3.5 w-3.5" /> Save Draft
          </button>
          <button
            type="button"
            onClick={() => void handleSave('published')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-1.5 text-xs font-semibold text-[#101827]"
          >
            Publish Lesson
          </button>
        </div>
      </div>

      {validationMsg && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
            validationMsg.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-[#22C55E]'
              : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
          }`}
        >
          {validationMsg.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          {validationMsg.text}
        </div>
      )}

      {/* Main 3-Column Builder Workspace */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left: Saved Lessons List */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 xl:col-span-3 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Saved Lessons ({lessons.length})</h3>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('New Interactive Lesson');
                setSummary('');
                setStartingFen(START_FEN);
                setSteps([]);
                setQuiz([]);
                setActiveStepIdx(-1);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-[#E5B85C]"
            >
              <Plus className="h-3.5 w-3.5" /> New
            </button>
          </div>
          <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
            {lessons.map((l) => (
              <div
                key={l.id}
                onClick={() => loadExistingLesson(l)}
                className={`cursor-pointer rounded-xl border p-2.5 text-xs transition ${
                  editingId === l.id
                    ? 'border-[#E5B85C] bg-[#E5B85C]/10'
                    : 'border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-[#202D42]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-slate-900 dark:text-[#F8FAFC] leading-snug">{l.title}</p>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await academyApi.adminDeleteStudioLesson(l.id);
                      if (editingId === l.id) setEditingId(null);
                      await loadLessons();
                      onNotify('Lesson deleted.');
                    }}
                    className="text-slate-400 hover:text-red-500"
                    aria-label="Delete lesson"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#AAB7C9] capitalize">
                  {l.difficulty} · {l.status} {l.ai_generated ? '· AI' : ''}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Center: Live Interactive Board + Move Timeline */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 xl:col-span-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mx-auto max-w-[380px]">
            <InteractiveLessonBoard
              pieces={pieces}
              preferences={preferences}
              arrows={arrows}
              highlightSquares={activeStep?.highlightSquares || []}
              interactive={!previewMode}
              onPieceMove={handleBoardMove}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={activeStepIdx < 0}
                onClick={() => setActiveStepIdx((i) => Math.max(-1, i - 1))}
                className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-[#AAB7C9]">
                Step {activeStepIdx + 1} / {steps.length}
              </span>
              <button
                type="button"
                disabled={activeStepIdx >= steps.length - 1}
                onClick={() => setActiveStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {!previewMode && steps.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = steps.slice(0, -1);
                  setSteps(next);
                  setActiveStepIdx(next.length - 1);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
              >
                <Undo2 className="h-3.5 w-3.5" /> Undo Last
              </button>
            )}
          </div>

          {/* Clickable Move Chips Timeline */}
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-50 p-2.5 dark:bg-[#101827]">
            <button
              type="button"
              onClick={() => setActiveStepIdx(-1)}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                activeStepIdx === -1 ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-500 hover:bg-slate-200/60 dark:hover:bg-[#182235]'
              }`}
            >
              Start
            </button>
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveStepIdx(idx)}
                className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold ${
                  activeStepIdx === idx ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-700 hover:bg-slate-200/60 dark:text-[#F8FAFC] dark:hover:bg-[#182235]'
                }`}
              >
                {idx + 1}. {s.moveSan}
              </button>
            ))}
          </div>

          {previewMode && activeStep && (
            <div className="rounded-xl border border-[#E5B85C]/40 bg-[#E5B85C]/10 p-3 text-xs space-y-1">
              <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">{activeStep.title}</p>
              <p className="text-slate-700 dark:text-slate-200">{activeStep.explanation || 'No coaching note added yet.'}</p>
            </div>
          )}
        </div>

        {/* Right: Metadata, Step Editor, Variation Builder & Quiz */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 xl:col-span-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="space-y-2.5 text-xs">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Lesson title"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]"
              />
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-slate-700 dark:bg-[#101827]"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
              <input
                type="number"
                min={0}
                value={rewardPoints}
                onChange={(e) => setRewardPoints(Number(e.target.value) || 0)}
                placeholder="Pts"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 tabular-nums dark:border-slate-700 dark:bg-[#101827]"
              />
            </div>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Short lesson summary for students"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]"
            />
          </div>

          {activeStep ? (
            <div className="space-y-3 border-t border-slate-200 pt-3 text-xs dark:border-slate-700">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Step {activeStepIdx + 1}: <span className="font-mono text-amber-600 dark:text-[#E5B85C]">{activeStep.moveSan}</span>
                </h4>
                <button
                  type="button"
                  disabled={explaining}
                  onClick={() => void handleAiExplainStep()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E5B85C]/15 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-[#E5B85C]/25 dark:text-[#E5B85C]"
                >
                  <Sparkles className="h-3 w-3" /> {explaining ? 'Writing...' : 'AI Explain Move'}
                </button>
              </div>
              <input
                value={activeStep.title}
                onChange={(e) =>
                  setSteps((prev) => prev.map((s, i) => (i === activeStepIdx ? { ...s, title: e.target.value } : s)))
                }
                placeholder="Step heading"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]"
              />
              <textarea
                rows={3}
                value={activeStep.explanation}
                onChange={(e) =>
                  setSteps((prev) => prev.map((s, i) => (i === activeStepIdx ? { ...s, explanation: e.target.value } : s)))
                }
                placeholder="Coaching explanation shown to the student"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]"
              />

              {/* Variation Builder */}
              <div className="rounded-xl bg-slate-50 p-3 space-y-2 dark:bg-[#101827]">
                <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-[#F8FAFC]">
                  <GitBranch className="h-3.5 w-3.5 text-[#E5B85C]" /> Variation Builder ({activeStep.variations?.length || 0})
                </p>
                {(activeStep.variations || []).map((v, vi) => (
                  <div key={vi} className="text-[11px] text-slate-600 dark:text-[#AAB7C9] border-b border-slate-200/60 pb-1 dark:border-slate-800">
                    <strong>{v.label}:</strong> <span className="font-mono">{v.movesSan.join(' ')}</span> — {v.note}
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-1.5">
                  <input value={varLabel} onChange={(e) => setVarLabel(e.target.value)} placeholder="Line name" className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#182235]" />
                  <input value={varMoves} onChange={(e) => setVarMoves(e.target.value)} placeholder="e.g. Bc5 Nf3" className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-[#182235]" />
                </div>
                <div className="flex gap-1.5">
                  <input value={varNote} onChange={(e) => setVarNote(e.target.value)} placeholder="Optional branch note" className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#182235]" />
                  <button type="button" onClick={handleAddVariation} className="rounded-lg bg-[#E5B85C] px-2.5 py-1 text-[11px] font-semibold text-[#101827]">
                    Add
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
              Make a move on the chessboard to add your first interactive step.
            </p>
          )}

          {/* Quick Quiz Builder */}
          <div className="border-t border-slate-200 pt-3 space-y-2 text-xs dark:border-slate-700">
            <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">Lesson Quiz ({quiz.length})</p>
            <input value={qPrompt} onChange={(e) => setQPrompt(e.target.value)} placeholder="Quiz question" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]" />
            <div className="grid grid-cols-2 gap-1.5">
              <input value={qOpts} onChange={(e) => setQOpts(e.target.value)} placeholder="Options (comma separated)" className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]" />
              <input value={qAns} onChange={(e) => setQAns(e.target.value)} placeholder="Correct answer" className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]" />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!qPrompt.trim() || !qOpts.trim() || !qAns.trim()) return;
                setQuiz((prev) => [...prev, { question: qPrompt.trim(), options: qOpts.split(',').map((o) => o.trim()).filter(Boolean), answer: qAns.trim() }]);
                setQPrompt('');
                setQOpts('');
                setQAns('');
              }}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold hover:border-[#E5B85C] dark:border-slate-700"
            >
              + Add Question
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
