import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CopyCheck,
  Globe,
  Lightbulb,
  Puzzle,
  ShieldAlert,
  Sparkles,
  SpellCheck,
  Trash2,
  TrendingDown,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { InteractiveLessonBoard, type BoardPieceMap } from '../InteractiveLessonBoard.tsx';
import type { BoardPreferences } from '../../../chess/types.ts';
import type { PieceType } from '../../../chess/beginnerCurriculum.ts';

interface AdminAiAssistantTabProps {
  preferences: BoardPreferences;
  onNotify: (msg: string) => void;
}

type ToolId =
  | 'queue'
  | 'lesson'
  | 'puzzle'
  | 'explain'
  | 'grammar'
  | 'seo'
  | 'duplicates'
  | 'insights';

interface AiDraftRow {
  id: string;
  kind: 'lesson' | 'puzzle' | 'seo' | 'explanation';
  title: string;
  payload_json: string;
  validation_status: 'valid' | 'invalid' | 'unverified';
  validation_notes: string;
  status: 'pending' | 'approved' | 'rejected';
  model_used: string;
  created_by: string;
  created_at: string;
}

function fenToPieces(fen: string): BoardPieceMap | null {
  try {
    const c = new Chess(fen);
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const map: BoardPieceMap = {};
    c.board().forEach((row, r) =>
      row.forEach((sq, f) => {
        if (sq) map[`${files[f]}${8 - r}`] = { type: sq.type as PieceType, color: sq.color };
      })
    );
    return map;
  } catch {
    return null;
  }
}

export const AdminAiAssistantTab: React.FC<AdminAiAssistantTabProps> = ({ preferences, onNotify }) => {
  const [tool, setTool] = useState<ToolId>('queue');
  const [drafts, setDrafts] = useState<AiDraftRow[]>([]);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [busy, setBusy] = useState(false);

  // Lesson gen
  const [lTopic, setLTopic] = useState('The London System Opening Principles');
  const [lDiff, setLDiff] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [lCat, setLCat] = useState('Openings');

  // Puzzle gen
  const [pTheme, setPTheme] = useState('Back-rank checkmate');
  const [pDiff, setPDiff] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');

  // Move explain
  const [eFen, setEFen] = useState('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
  const [eMove, setEMove] = useState('Bc4');
  const [eResult, setEResult] = useState('');

  // Grammar check
  const [gText, setGText] = useState('');
  const [gResult, setGResult] = useState('');

  // SEO gen
  const [sTitle, setSTitle] = useState('');
  const [sContent, setSContent] = useState('');
  const [sResult, setSResult] = useState<Record<string, unknown> | null>(null);

  // Duplicates
  const [dupScan, setDupScan] = useState<{ scanned: number; duplicates: { a: string; b: string; kind: string; scorePct: number; reason: string }[] } | null>(null);

  // Insights
  const [insightMode, setInsightMode] = useState('engagement');
  const [insightQuestion, setInsightQuestion] = useState('');
  const [insightResult, setInsightResult] = useState('');

  const loadDrafts = async () => {
    try {
      const r = await academyApi.adminAiDrafts();
      setDrafts(r.drafts as unknown as AiDraftRow[]);
      setAiConfigured(r.configured);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load AI queue.');
    }
  };

  useEffect(() => {
    void loadDrafts();
  }, []);

  const pendingCount = drafts.filter((d) => d.status === 'pending').length;

  return (
    <div className="space-y-5">
      {!aiConfigured && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-[#E5B85C]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          AI generation endpoints require GEMINI_API_KEY in Settings &gt; Secrets. Duplicate scanning and draft approval still work offline.
        </div>
      )}

      {/* Tool Navigation Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-700/60 dark:bg-[#182235]">
        {[
          { id: 'queue', label: `Approval Queue (${pendingCount})`, icon: CheckCircle2 },
          { id: 'lesson', label: 'Generate Lesson', icon: BookOpen },
          { id: 'puzzle', label: 'Generate Puzzle', icon: Puzzle },
          { id: 'explain', label: 'Explain Move', icon: Sparkles },
          { id: 'grammar', label: 'Spelling & Grammar', icon: SpellCheck },
          { id: 'seo', label: 'SEO Generator', icon: Globe },
          { id: 'duplicates', label: 'Duplicate Scanner', icon: CopyCheck },
          { id: 'insights', label: 'Analytics & Troubleshooting', icon: Lightbulb },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTool(id as ToolId)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              tool === id
                ? 'bg-[#E5B85C] text-[#101827]'
                : 'text-slate-600 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#202D42]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* APPROVAL QUEUE */}
      {tool === 'queue' && (
        <div className="space-y-3">
          {drafts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-700/60 dark:bg-[#182235]">
              <Sparkles className="mx-auto h-7 w-7 text-[#E5B85C]" />
              <p className="mt-2 text-xs font-medium text-slate-600 dark:text-[#AAB7C9]">
                No AI-generated drafts yet. Generate a lesson or puzzle to review and approve it here before publishing.
              </p>
            </div>
          ) : (
            drafts.map((d) => {
              const payload = (() => {
                try {
                  return JSON.parse(d.payload_json) as Record<string, unknown>;
                } catch {
                  return {};
                }
              })();
              const previewFen = d.kind === 'puzzle' ? String(payload.fen || '') : String(payload.startingFen || '');
              const boardPieces = previewFen ? fenToPieces(previewFen) : null;
              return (
                <div
                  key={d.id}
                  className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 lg:grid-cols-4 dark:border-slate-700/60 dark:bg-[#182235]"
                >
                  {boardPieces && (
                    <div className="mx-auto w-full max-w-[160px]">
                      <InteractiveLessonBoard pieces={boardPieces} preferences={preferences} interactive={false} />
                    </div>
                  )}
                  <div className={`space-y-2 text-xs ${boardPieces ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-[#E5B85C]">
                          {d.kind} · {d.status}
                        </p>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{d.title}</h3>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          d.validation_status === 'valid'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#22C55E]'
                            : 'bg-red-500/15 text-red-600 dark:text-red-400'
                        }`}
                      >
                        {d.validation_status === 'valid' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        {d.validation_status === 'valid' ? 'Engine Verified' : 'Needs Fix'}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-[#AAB7C9]">{d.validation_notes}</p>
                    {d.kind === 'puzzle' && (
                      <p className="font-mono text-[11px] text-amber-700 dark:text-[#E5B85C]">
                        Solution: {String(payload.solutionSan || '')} — {String(payload.explanation || '')}
                      </p>
                    )}
                    {d.kind === 'lesson' && Array.isArray(payload.steps) && (
                      <p className="font-mono text-[11px] text-slate-500">
                        Moves: {(payload.steps as { moveSan: string }[]).map((s) => s.moveSan).join(' ')}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {d.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={d.validation_status === 'invalid'}
                            onClick={async () => {
                              try {
                                await academyApi.adminAiApproveDraft(d.id);
                                await loadDrafts();
                                onNotify(`Approved & published "${d.title}"!`);
                              } catch (err) {
                                onNotify(err instanceof Error ? err.message : 'Approval blocked.');
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#E5B85C] px-3 py-1.5 font-semibold text-[#101827] disabled:opacity-40"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await academyApi.adminAiRejectDraft(d.id);
                              await loadDrafts();
                              onNotify('Draft rejected.');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await academyApi.adminAiDeleteDraft(d.id);
                          await loadDrafts();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg p-1.5 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* GENERATE LESSON */}
      {tool === 'lesson' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Generate Interactive Chess Lesson</h3>
          <p className="text-slate-500 dark:text-[#AAB7C9]">
            AI creates a structured lesson with moves, coaching explanations, and a quiz. Every move is checked with <span className="font-mono">chess.js</span> and placed in the Approval Queue before publishing.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <input value={lTopic} onChange={(e) => setLTopic(e.target.value)} placeholder="Topic (e.g. Sicilian Najdorf basics)" className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
            <select value={lDiff} onChange={(e) => setLDiff(e.target.value as typeof lDiff)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]">
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <input value={lCat} onChange={(e) => setLCat(e.target.value)} placeholder="Category" className="w-full max-w-xs rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await academyApi.adminAiGenerateLesson({ topic: lTopic, difficulty: lDiff, category: lCat });
                onNotify(`Draft queued (${res.validationStatus}): ${res.validationNotes}`);
                await loadDrafts();
                setTool('queue');
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Generation failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" /> {busy ? 'Generating & Validating...' : 'Generate Lesson Draft'}
          </button>
        </div>
      )}

      {/* GENERATE PUZZLE */}
      {tool === 'puzzle' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Generate Tactical Chess Puzzle</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input value={pTheme} onChange={(e) => setPTheme(e.target.value)} placeholder="Theme (Fork, Pin, Mate in 1...)" className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
            <select value={pDiff} onChange={(e) => setPDiff(e.target.value as typeof pDiff)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]">
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await academyApi.adminAiGeneratePuzzle({ theme: pTheme, difficulty: pDiff });
                onNotify(`Puzzle queued (${res.validationStatus}): ${res.validationNotes}`);
                await loadDrafts();
                setTool('queue');
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Puzzle generation failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827] disabled:opacity-50"
          >
            <Puzzle className="h-3.5 w-3.5" /> {busy ? 'Composing & Validating...' : 'Generate Puzzle Draft'}
          </button>
        </div>
      )}

      {/* EXPLAIN MOVE */}
      {tool === 'explain' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Explain Individual Move</h3>
          <input value={eFen} onChange={(e) => setEFen(e.target.value)} placeholder="Position FEN" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827]" />
          <div className="flex gap-2">
            <input value={eMove} onChange={(e) => setEMove(e.target.value)} placeholder="SAN move (e.g. Bc4)" className="w-40 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827]" />
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await academyApi.adminAiExplainMove(eFen, eMove);
                  setEResult(res.explanation);
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Move explanation failed.');
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
            >
              {busy ? 'Analyzing...' : 'Validate & Explain'}
            </button>
          </div>
          {eResult && <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3.5 text-slate-700 dark:bg-[#101827] dark:text-slate-200">{eResult}</p>}
        </div>
      )}

      {/* SPELLING & GRAMMAR */}
      {tool === 'grammar' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Article Spelling &amp; Grammar Checker</h3>
          <textarea rows={5} value={gText} onChange={(e) => setGText(e.target.value)} placeholder="Paste lesson copy or article text to proofread..." className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await academyApi.adminAiCheckGrammar(gText);
                setGResult(res.result);
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Proofread failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
          >
            {busy ? 'Checking...' : 'Check Spelling & Grammar'}
          </button>
          {gResult && <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3.5 font-sans text-xs text-slate-700 dark:bg-[#101827] dark:text-slate-200">{gResult}</pre>}
        </div>
      )}

      {/* SEO GENERATOR */}
      {tool === 'seo' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Generate SEO Title, Description &amp; Keywords</h3>
          <input value={sTitle} onChange={(e) => setSTitle(e.target.value)} placeholder="Page or lesson title" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
          <textarea rows={3} value={sContent} onChange={(e) => setSContent(e.target.value)} placeholder="Summary or draft content" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]" />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await academyApi.adminAiGenerateSeo(sTitle, sContent);
                setSResult(res.seo);
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'SEO generation failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
          >
            {busy ? 'Generating...' : 'Generate SEO Metadata'}
          </button>
          {sResult && (
            <div className="rounded-xl bg-slate-50 p-3.5 space-y-1.5 dark:bg-[#101827]">
              <p><strong>SEO Title:</strong> {String(sResult.seoTitle || '')}</p>
              <p><strong>Meta Description:</strong> {String(sResult.metaDescription || '')}</p>
              <p><strong>Slug:</strong> <span className="font-mono">/{String(sResult.slug || '')}</span></p>
              {Array.isArray(sResult.keywords) && (
                <p><strong>Keywords:</strong> {(sResult.keywords as string[]).join(', ')}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* DUPLICATE CONTENT SCANNER */}
      {tool === 'duplicates' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Duplicate Content &amp; FEN Scanner</h3>
              <p className="text-slate-500 dark:text-[#AAB7C9]">Scans all openings, tutorials, visual lessons, and puzzles for duplicate positions or overlapping copy.</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await academyApi.adminAiAuditDuplicates();
                setDupScan(res);
                onNotify(`Scanned ${res.scanned} items.`);
              }}
              className="rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
            >
              Run Scan
            </button>
          </div>
          {dupScan && (
            dupScan.duplicates.length === 0 ? (
              <p className="text-emerald-600 dark:text-[#22C55E] font-semibold">
                Scanned {dupScan.scanned} items — zero duplicate positions or high-overlap articles found!
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dupScan.duplicates.map((dup, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{dup.a} ↔ {dup.b}</p>
                      <p className="text-[11px] text-slate-500">{dup.reason}</p>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-amber-600 dark:text-[#E5B85C]">
                      {dup.scorePct}% ({dup.kind})
                    </span>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}

      {/* INSIGHTS: ENGAGEMENT, RELATED, TOPICS, STUDENTS, ANOMALIES, TROUBLESHOOT */}
      {tool === 'insights' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { id: 'engagement', label: 'Poor Engagement', icon: TrendingDown },
              { id: 'related', label: 'Related Lessons', icon: BookOpen },
              { id: 'topics', label: 'New Topics', icon: Lightbulb },
              { id: 'student_summary', label: 'Student Summary', icon: Users },
              { id: 'anomalies', label: 'Unusual Activity', icon: ShieldAlert },
              { id: 'troubleshoot', label: 'Troubleshoot', icon: Wrench },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setInsightMode(id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 font-semibold ${
                  insightMode === id
                    ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-amber-700 dark:text-[#E5B85C]'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          {(insightMode === 'related' || insightMode === 'troubleshoot') && (
            <input
              value={insightQuestion}
              onChange={(e) => setInsightQuestion(e.target.value)}
              placeholder={insightMode === 'related' ? 'Which lesson or opening should we suggest related lessons for?' : 'Paste the error message or question to troubleshoot...'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]"
            />
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await academyApi.adminAiInsights(insightMode, insightQuestion);
                setInsightResult(res.result);
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'AI analysis failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 font-semibold text-[#101827]"
          >
            <Sparkles className="h-3.5 w-3.5" /> {busy ? 'Analyzing Live Data...' : 'Run AI Analysis'}
          </button>
          {insightResult && (
            <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-800 dark:bg-[#101827] dark:text-slate-200">
              {insightResult}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
