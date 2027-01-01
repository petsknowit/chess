import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Crown,
  Eye,
  Flame,
  GraduationCap,
  Lightbulb,
  Lock,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { EvalBar } from './EvalBar.tsx';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import {
  applyMoveToLastMovedPieces,
  computeLastMovedPiecesFromMoves,
  computeLastMovedPiecesFromSteps,
  EMPTY_LAST_MOVED_PIECES,
  syncLastMovedWithPosition,
  type LastMovedPieces,
} from '../../chess/lastMovedPieces.ts';
import {
  formatEvalCp,
  runFullSovereignAnalysis,
  type EngineQueryFn,
  type SovereignAnalyzedMove,
  type SovereignGameAnalysisReport,
  type SovereignKeyMoment,
  type SovereignRecommendedMove,
} from '../../chess/sovereignAnalysis.ts';
import type {
  BoardArrow,
  BoardPreferences,
  ColorSide,
  EndgameDifficultyRank,
  SovereignAnalysisAccessInfo,
  SovereignMoveClassification,
} from '../../chess/types.ts';

interface SovereignAnalysisPanelProps {
  levelId: string;
  levelTitle: string;
  difficultyRank: EndgameDifficultyRank | '';
  fenStart: string;
  liveFen: string;
  moves: string[];
  playerColor: ColorSide;
  preferences: BoardPreferences;
  accessInfo: SovereignAnalysisAccessInfo;
  queryEngine: EngineQueryFn;
  onLogUsage: (stats: { movesAnalyzed: number; depthUsed: number; durationMs: number }) => void;
  onReturnToTrial: () => void;
}

type AnalysisTab = 'moves' | 'insights' | 'recommended' | 'moments';

const CLASSIFICATION_STYLES: Record<
  SovereignMoveClassification,
  { badge: string; text: string; icon: React.ComponentType<{ className?: string }> }
> = {
  'Brilliant Move': {
    badge: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/40',
    text: 'text-cyan-400',
    icon: Sparkles,
  },
  'Best Move': {
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40',
    text: 'text-emerald-400',
    icon: CheckCircle2,
  },
  'Excellent Move': {
    badge: 'bg-teal-500/15 text-teal-400 border-teal-500/40',
    text: 'text-teal-400',
    icon: TrendingUp,
  },
  'Good Move': {
    badge: 'bg-sky-500/15 text-sky-400 border-sky-500/40',
    text: 'text-sky-400',
    icon: Check,
  },
  Inaccuracy: {
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/40',
    text: 'text-amber-400',
    icon: AlertCircle,
  },
  Mistake: {
    badge: 'bg-orange-500/15 text-orange-400 border-orange-500/40',
    text: 'text-orange-400',
    icon: AlertTriangle,
  },
  Blunder: {
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/40',
    text: 'text-rose-400',
    icon: XCircle,
  },
  'Missed Opportunity': {
    badge: 'bg-violet-500/15 text-violet-400 border-violet-500/40',
    text: 'text-violet-400',
    icon: Zap,
  },
};

export const SovereignAnalysisPanel: React.FC<SovereignAnalysisPanelProps> = ({
  levelTitle,
  difficultyRank,
  fenStart,
  liveFen,
  moves,
  playerColor,
  preferences,
  accessInfo,
  queryEngine,
  onLogUsage,
  onReturnToTrial,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const isLight = preferences.themeMode === 'light';

  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: moves.length + 1,
  });
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SovereignGameAnalysisReport | null>(null);

  const [activeTab, setActiveTab] = useState<AnalysisTab>('moves');
  const [teachMe, setTeachMe] = useState<boolean>(
    difficultyRank === 'Beginner' && accessInfo.features.teachMe
  );
  const [boardOrientation, setBoardOrientation] = useState<ColorSide>(playerColor);

  // Separate review ply cursor (-1 = start position, moves.length - 1 = current live position)
  const [reviewPly, setReviewPly] = useState<number>(moves.length - 1);
  const [previewMove, setPreviewMove] = useState<SovereignRecommendedMove | null>(null);

  const cancelledRef = useRef(false);
  const usageLoggedRef = useRef(false);
  const onLogUsageRef = useRef(onLogUsage);
  onLogUsageRef.current = onLogUsage;

  useEffect(() => {
    cancelledRef.current = false;
    setLoading(true);
    setError(null);
    setPreviewMove(null);
    setReviewPly(moves.length - 1);

    const execute = async () => {
      try {
        const result = await runFullSovereignAnalysis({
          fenStart,
          moves,
          playerColor,
          difficultyRank,
          analysisDepth: accessInfo.config.analysisDepth,
          engineStrength: accessInfo.config.engineStrength,
          recommendedMovesCount: accessInfo.config.recommendedMovesCount,
          queryEngine,
          onProgress: (done, total) => {
            if (!cancelledRef.current) setProgress({ done, total });
          },
          isCancelled: () => cancelledRef.current,
        });
        if (cancelledRef.current) return;
        setReport(result);
        setReviewPly(result.moves.length - 1);
        setLoading(false);

        if (!usageLoggedRef.current) {
          usageLoggedRef.current = true;
          onLogUsageRef.current({
            movesAnalyzed: result.totalPlies,
            depthUsed: result.depthUsed,
            durationMs: result.durationMs,
          });
        }
      } catch (err) {
        if (!cancelledRef.current) {
          setError((err as Error).message || 'Could not complete engine analysis.');
          setLoading(false);
        }
      }
    };

    void execute();
    return () => {
      cancelledRef.current = true;
    };
    // Run once when opened for this snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconstruct fallback position timeline even while loading
  const fallbackFens = useMemo(() => {
    const out: Array<{
      fen: string;
      lastMove: { from: string; to: string } | null;
      lastMovedPieces: LastMovedPieces;
    }> = [];
    const c = new Chess(fenStart);
    let tracked: LastMovedPieces = EMPTY_LAST_MOVED_PIECES;
    out.push({ fen: c.fen(), lastMove: null, lastMovedPieces: tracked });
    for (const san of moves) {
      const m = c.move(san);
      if (!m) break;
      tracked = syncLastMovedWithPosition(
        c,
        applyMoveToLastMovedPieces(tracked, {
          color: m.color,
          from: m.from,
          to: m.to,
          flags: m.flags,
        })
      );
      out.push({ fen: c.fen(), lastMove: { from: m.from, to: m.to }, lastMovedPieces: tracked });
    }
    return out;
  }, [fenStart, moves]);

  const selectedMove: SovereignAnalyzedMove | null =
    report && reviewPly >= 0 && reviewPly < report.moves.length ? report.moves[reviewPly] : null;

  const boardFen = useMemo(() => {
    if (previewMove) return previewMove.previewFen;
    if (selectedMove) return selectedMove.fenAfter;
    const fb = fallbackFens[reviewPly + 1];
    return fb?.fen || liveFen;
  }, [previewMove, selectedMove, fallbackFens, reviewPly, liveFen]);

  const boardLastMove = useMemo(() => {
    if (previewMove) return { from: previewMove.from, to: previewMove.to };
    if (selectedMove) return { from: selectedMove.from, to: selectedMove.to };
    const fb = fallbackFens[reviewPly + 1];
    return fb?.lastMove || null;
  }, [previewMove, selectedMove, fallbackFens, reviewPly]);

  const boardLastMovedPieces = useMemo((): LastMovedPieces => {
    if (previewMove) {
      const base = computeLastMovedPiecesFromMoves(moves, fenStart);
      try {
        const moverColor = new Chess(liveFen).turn();
        const updated = applyMoveToLastMovedPieces(base, {
          color: moverColor,
          from: previewMove.from,
          to: previewMove.to,
        });
        return syncLastMovedWithPosition(new Chess(previewMove.previewFen), updated);
      } catch {
        return base;
      }
    }
    if (report && reviewPly >= 0) {
      return computeLastMovedPiecesFromSteps(report.moves, reviewPly + 1);
    }
    const fb = fallbackFens[reviewPly + 1];
    return fb?.lastMovedPieces || EMPTY_LAST_MOVED_PIECES;
  }, [previewMove, moves, fenStart, liveFen, report, reviewPly, fallbackFens]);

  const boardArrows: BoardArrow[] = useMemo(() => {
    if (previewMove) return previewMove.arrows;
    if (selectedMove) return selectedMove.arrows;
    if (reviewPly === moves.length - 1 && report?.recommendedMoves?.[0]) {
      return [
        {
          from: report.recommendedMoves[0].from,
          to: report.recommendedMoves[0].to,
          color: '#10B981',
        },
      ];
    }
    return [];
  }, [previewMove, selectedMove, reviewPly, moves.length, report]);

  const activeEvalCp = useMemo(() => {
    if (previewMove) return previewMove.evalCp;
    if (selectedMove) return selectedMove.evalAfterCp;
    if (report) return report.positionInsights.evalCp;
    return 0;
  }, [previewMove, selectedMove, report]);

  const jumpToPly = (targetPly: number) => {
    setPreviewMove(null);
    const maxPly = (report?.moves.length ?? moves.length) - 1;
    setReviewPly(Math.max(-1, Math.min(maxPly, targetPly)));
  };

  const handleSelectCandidatePreview = (candidate: SovereignRecommendedMove) => {
    setReviewPly(moves.length - 1);
    setPreviewMove((prev) => (prev?.san === candidate.san ? null : candidate));
  };

  const handleJumpToMoment = (moment: SovereignKeyMoment) => {
    setPreviewMove(null);
    setReviewPly(moment.ply);
    setActiveTab('moves');
  };

  const cardSurface = isLight
    ? 'border-slate-200 bg-white text-slate-900'
    : 'border-slate-800 bg-slate-900/95 text-slate-100';
  const subSurface = isLight
    ? 'border-slate-200 bg-slate-50 text-slate-800'
    : 'border-slate-800 bg-slate-950/70 text-slate-200';
  const mutedText = isLight ? 'text-slate-500' : 'text-slate-400';

  const features = accessInfo.features;

  return (
    <div
      className={`flex flex-col ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-900 text-white'}`}
    >
      {/* Analysis Header Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 ${
          isLight ? 'border-slate-200 bg-white' : 'border-slate-800 bg-slate-950/85'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 font-black uppercase tracking-wider text-cyan-500">
              <Sparkles className="h-3.5 w-3.5" /> Live Trial Analysis
            </span>
            <span className={mutedText}>·</span>
            <span className={mutedText}>{difficultyRank || 'Gauntlet'}</span>
            <span className={mutedText}>·</span>
            <span className={`tabular-nums ${mutedText}`}>
              {moves.length} plies analyzed (Depth {accessInfo.config.analysisDepth})
            </span>
            {accessInfo.tier === 'admin' && (
              <>
                <span className={mutedText}>·</span>
                <span className="font-bold text-amber-400">Admin Unlimited</span>
              </>
            )}
          </div>
          <h3 className="truncate text-sm font-black sm:text-base">{levelTitle} — Review</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Teach Me Learning Mode Toggle */}
          {features.teachMe && (
            <button
              type="button"
              onClick={() => setTeachMe((v) => !v)}
              aria-pressed={teachMe}
              className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                teachMe
                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-400'
                  : isLight
                    ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                    : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              <span>Teach Me: {teachMe ? 'ON' : 'OFF'}</span>
            </button>
          )}

          {/* Prominent Return to Trial Button */}
          <button
            type="button"
            onClick={onReturnToTrial}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-black text-white shadow-md transition hover:opacity-95 ${
              isCartoon
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600'
                : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Trial</span>
          </button>
        </div>
      </div>

      {/* Loading Progress Strip */}
      {loading && (
        <div
          className={`border-b px-4 py-2.5 sm:px-6 ${
            isLight ? 'border-slate-200 bg-cyan-50' : 'border-slate-800 bg-cyan-950/25'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-2 text-cyan-500">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Evaluating position {progress.done} of {progress.total} with chess engine...
            </span>
            <span className="tabular-nums text-cyan-500">
              {progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-700/40">
            <div
              className="h-full rounded-full bg-cyan-500 transition-all duration-150"
              style={{
                width: `${
                  progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 20
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="m-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Main Responsive Two-Zone Workspace */}
      <div className="grid grid-cols-1 gap-5 p-4 lg:grid-cols-12 sm:p-6">
        {/* LEFT ZONE: Interactive Isolated Review Chessboard */}
        <div className="flex flex-col items-center lg:col-span-5">
          {previewMove && (
            <div className="mb-2.5 flex w-full max-w-[430px] items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs">
              <span className="font-bold text-emerald-300">
                Previewing: {previewMove.san} ({previewMove.evalDisplay})
                {previewMove.replySan ? ` · Reply: ${previewMove.replySan}` : ''}
              </span>
              <button
                type="button"
                onClick={() => setPreviewMove(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900/70 px-2 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                <X className="h-3 w-3" /> Clear
              </button>
            </div>
          )}

          <div className="flex w-full max-w-[430px] items-stretch gap-2">
            <EvalBar evalCp={activeEvalCp} orientation={boardOrientation} />
            <div className="relative aspect-square flex-1 overflow-hidden rounded-2xl shadow-xl">
              <ChessBoard
                fen={boardFen}
                orientation={boardOrientation}
                interactive={false}
                onMove={() => false}
                preferences={preferences}
                lastMove={boardLastMove}
                lastMovedPieces={boardLastMovedPieces}
                recommendedArrows={boardArrows}
              />
            </div>
          </div>

          {/* Interactive Playback Controls */}
          <div className="mt-3 flex w-full max-w-[430px] flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => jumpToPly(-1)}
                disabled={reviewPly <= -1}
                title="Starting position"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border text-xs transition disabled:opacity-35 ${subSurface}`}
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(reviewPly - 1)}
                disabled={reviewPly <= -1}
                title="Previous move"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border text-xs transition disabled:opacity-35 ${subSurface}`}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(reviewPly + 1)}
                disabled={reviewPly >= moves.length - 1}
                title="Next move"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border text-xs transition disabled:opacity-35 ${subSurface}`}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(moves.length - 1)}
                disabled={reviewPly >= moves.length - 1 && !previewMove}
                title="Jump to current game position"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border text-xs transition disabled:opacity-35 ${subSurface}`}
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBoardOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition ${subSurface}`}
              >
                <RefreshCw className="h-3 w-3" /> Flip
              </button>
              <button
                type="button"
                onClick={() => jumpToPly(moves.length - 1)}
                className="flex h-9 items-center gap-1 rounded-lg bg-cyan-600 px-3 text-[11px] font-bold text-white hover:bg-cyan-500"
              >
                <Target className="h-3 w-3" /> Live Pos
              </button>
            </div>
          </div>

          {/* Currently Inspected Move Quick Card */}
          <div className={`mt-3 w-full max-w-[430px] rounded-2xl border p-3.5 text-xs ${cardSurface}`}>
            {previewMove ? (
              <div className="space-y-1">
                <p className="font-black text-emerald-400">
                  Candidate #{previewMove.rank}: {previewMove.san} ({previewMove.evalDisplay})
                </p>
                <p className="leading-relaxed">
                  {teachMe ? previewMove.teachMeNote : previewMove.whyStrong}
                </p>
                <p className={mutedText}>{previewMove.opponentResponseNote}</p>
              </div>
            ) : selectedMove ? (
              (() => {
                const style = CLASSIFICATION_STYLES[selectedMove.classification];
                const Icon = style.icon;
                return (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-sm font-black">
                        {selectedMove.moveNumber}
                        {selectedMove.side === 'w' ? '.' : '...'} {selectedMove.san}{' '}
                        <span className={`text-[11px] font-sans ${mutedText}`}>
                          ({selectedMove.isPlayerMove ? 'You' : 'AI'})
                        </span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${style.badge}`}
                      >
                        <Icon className="h-3 w-3" />
                        {selectedMove.classification}
                      </span>
                    </div>
                    <p className={`font-mono text-[11px] tabular-nums ${mutedText}`}>
                      Eval: {formatEvalCp(selectedMove.evalBeforeCp)} →{' '}
                      {formatEvalCp(selectedMove.evalAfterCp)}
                      {selectedMove.bestSan !== selectedMove.san && (
                        <span className="ml-2 font-sans font-bold text-amber-400">
                          Best alternative: {selectedMove.bestSan}
                        </span>
                      )}
                    </p>
                    <p className="leading-relaxed">
                      {teachMe ? selectedMove.teachMeExplanation : selectedMove.explanation}
                    </p>
                    <p className={`text-[11px] ${mutedText}`}>{selectedMove.consequences}</p>
                  </div>
                );
              })()
            ) : (
              <div className="space-y-1">
                <p className="font-bold">Starting Position</p>
                <p className={mutedText}>
                  {moves.length === 0
                    ? 'No moves played yet. Review Position Insights or Recommended Moves on the right before making your opening move.'
                    : 'Use the arrows above or click any move in the Moves tab to inspect every turn.'}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT ZONE: Tabbed Analysis Workspace */}
        <div className="flex flex-col space-y-4 lg:col-span-7">
          {/* Accuracy & Summary Telemetry Strip */}
          {report && (
            <div className={`grid grid-cols-2 gap-2.5 rounded-2xl border p-3 sm:grid-cols-4 ${cardSurface}`}>
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                  Your Accuracy
                </p>
                <p className="mt-0.5 text-lg font-black tabular-nums text-emerald-400">
                  {report.summaryCounts.playerAccuracy}%
                </p>
              </div>
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                  AI Accuracy
                </p>
                <p className="mt-0.5 text-lg font-black tabular-nums text-sky-400">
                  {report.summaryCounts.aiAccuracy}%
                </p>
              </div>
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                  Eval Now
                </p>
                <p className="mt-0.5 text-lg font-black tabular-nums">
                  {report.positionInsights.evalDisplay}
                </p>
              </div>
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                  Key Moments
                </p>
                <p className="mt-0.5 text-lg font-black tabular-nums text-amber-400">
                  {report.keyMoments.length}
                </p>
              </div>
            </div>
          )}

          {/* Analysis Navigation Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'moves', label: 'Moves', icon: BookOpen },
                { id: 'insights', label: 'Position', icon: Compass },
                { id: 'recommended', label: 'Best Moves', icon: Lightbulb },
                { id: 'moments', label: 'Key Moments', icon: Flame },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-400'
                      : isLight
                        ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  {t.id === 'moments' && report && report.keyMoments.length > 0 && (
                    <span className="ml-0.5 rounded bg-amber-500/20 px-1.5 py-0.2 text-[10px] tabular-nums text-amber-400">
                      {report.keyMoments.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab Panel Content */}
          <div className={`min-h-[340px] rounded-2xl border p-4 ${cardSurface}`}>
            {/* TAB 1: MOVE-BY-MOVE ANALYSIS */}
            {activeTab === 'moves' && (
              <div className="space-y-3">
                {!features.moveByMove ? (
                  <TierLockedNotice featureName="Move-by-Move Classification" />
                ) : !report ? (
                  <p className={`text-xs ${mutedText}`}>Analyzing game moves...</p>
                ) : report.moves.length === 0 ? (
                  <div className="space-y-2 py-6 text-center text-xs">
                    <p className="font-bold">Opening Position (Move 0)</p>
                    <p className={mutedText}>
                      Play moves in your trial or check Best Moves and Position Insights to plan your opening.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                    {report.moves.map((m) => {
                      const style = CLASSIFICATION_STYLES[m.classification];
                      const Icon = style.icon;
                      const isSelected = reviewPly === m.ply && !previewMove;
                      return (
                        <button
                          key={m.ply}
                          type="button"
                          onClick={() => jumpToPly(m.ply)}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? 'border-cyan-500 bg-cyan-500/10'
                              : isLight
                                ? 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                                : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-black tabular-nums">
                                {m.moveNumber}
                                {m.side === 'w' ? '.' : '...'} {m.san}
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  m.isPlayerMove ? 'text-emerald-400' : mutedText
                                }`}
                              >
                                {m.side === 'w' ? 'White' : 'Black'} · {m.isPlayerMove ? 'You' : 'AI'}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className={`font-mono text-[11px] tabular-nums ${mutedText}`}>
                                {formatEvalCp(m.evalBeforeCp)} → {formatEvalCp(m.evalAfterCp)}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${style.badge}`}
                              >
                                <Icon className="h-3 w-3" />
                                {m.classification}
                              </span>
                            </div>
                          </div>

                          <p className="mt-1.5 text-xs leading-relaxed">
                            {teachMe ? m.teachMeExplanation : m.explanation}
                          </p>
                          {m.bestSan !== m.san && (
                            <p className="mt-1 text-[11px] font-semibold text-amber-400">
                              Better alternative: {m.bestSan} · {m.consequences}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: CURRENT POSITION INSIGHTS */}
            {activeTab === 'insights' && (
              <div className="space-y-3 text-xs">
                {!features.positionInsights ? (
                  <TierLockedNotice featureName="Position Insights" />
                ) : !report ? (
                  <p className={mutedText}>Evaluating board structure and piece activity...</p>
                ) : (
                  <div className="max-h-[430px] space-y-3 overflow-y-auto pr-1">
                    {/* Advantage + Teach Me summary */}
                    <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black uppercase tracking-wider text-cyan-400 text-[11px]">
                          Evaluation & Advantage
                        </span>
                        <span className="font-mono font-black tabular-nums">
                          {report.positionInsights.advantageSide} · {report.positionInsights.evalDisplay}
                        </span>
                      </div>
                      <p className="mt-1.5 leading-relaxed">{report.positionInsights.advantageSummary}</p>
                      {teachMe && (
                        <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
                          <strong className="text-amber-300">Teach Me Breakdown:</strong>{' '}
                          {report.positionInsights.teachMeSummary}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <InsightCard
                        title="Material Balance"
                        subSurface={subSurface}
                        body={report.positionInsights.material.summary}
                      />
                      <InsightCard
                        title="Piece Activity & Development"
                        subSurface={subSurface}
                        body={report.positionInsights.pieceActivity.summary}
                      />
                      <InsightCard
                        title="King Safety"
                        subSurface={subSurface}
                        body={`${report.positionInsights.kingSafety.white} ${report.positionInsights.kingSafety.black}`}
                      />
                      <InsightCard
                        title="Pawn Structure"
                        subSurface={subSurface}
                        body={report.positionInsights.pawnStructure.summary}
                      />
                    </div>

                    {/* Tactical Threats, Hanging Pieces & Checkmate Threats */}
                    <div className={`rounded-xl border p-3.5 space-y-2 ${subSurface}`}>
                      <p className="font-black uppercase tracking-wider text-[11px] text-rose-400">
                        Tactical Threats, Exposed Pieces & Mate Checks
                      </p>
                      <ul className="list-disc space-y-1 pl-4">
                        {report.positionInsights.tacticalThreats.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                        {report.positionInsights.checkmateThreats.map((m, i) => (
                          <li key={`m-${i}`} className="font-semibold text-amber-400">
                            {m}
                          </li>
                        ))}
                      </ul>
                      {report.positionInsights.weakSquares.length > 0 && (
                        <p className={`pt-1 text-[11px] ${mutedText}`}>
                          Key weak outpost squares: {report.positionInsights.weakSquares.join(' · ')}
                        </p>
                      )}
                    </div>

                    {/* Opportunities for Both Sides */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className={`rounded-xl border p-3 ${subSurface}`}>
                        <p className="font-black text-[11px] uppercase tracking-wider text-emerald-400">
                          White Opportunities
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4">
                          {report.positionInsights.opportunitiesWhite.map((op, i) => (
                            <li key={i}>{op}</li>
                          ))}
                        </ul>
                      </div>
                      <div className={`rounded-xl border p-3 ${subSurface}`}>
                        <p className="font-black text-[11px] uppercase tracking-wider text-sky-400">
                          Black Opportunities
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4">
                          {report.positionInsights.opportunitiesBlack.map((op, i) => (
                            <li key={i}>{op}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: RECOMMENDED CANDIDATE MOVES (PREVIEW ONLY) */}
            {activeTab === 'recommended' && (
              <div className="space-y-3 text-xs">
                {!features.recommendedMoves ? (
                  <TierLockedNotice featureName="Recommended Candidate Moves" />
                ) : !report ? (
                  <p className={mutedText}>Calculating candidate lines...</p>
                ) : report.recommendedMoves.length === 0 ? (
                  <p className={mutedText}>
                    No candidate moves available (the game has reached a terminal chess state).
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <p className={mutedText}>
                        Select any candidate below to preview it on the board without changing your live game.
                      </p>
                      {previewMove && (
                        <button
                          type="button"
                          onClick={() => setPreviewMove(null)}
                          className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-800"
                        >
                          Clear Preview
                        </button>
                      )}
                    </div>
                    <div className="max-h-[390px] space-y-2.5 overflow-y-auto pr-1">
                      {report.recommendedMoves.map((cand) => {
                        const isPreviewing = previewMove?.san === cand.san;
                        return (
                          <div
                            key={cand.san}
                            className={`rounded-xl border p-3.5 transition ${
                              isPreviewing
                                ? 'border-emerald-500 bg-emerald-500/10'
                                : subSurface
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-xs font-black text-emerald-400">
                                  #{cand.rank} {cand.san}
                                </span>
                                <span className="font-mono text-xs font-bold tabular-nums">
                                  Eval: {cand.evalDisplay}
                                </span>
                                {cand.replySan && (
                                  <span className={`text-[11px] ${mutedText}`}>
                                    · Expected reply: <strong className="font-mono">{cand.replySan}</strong>
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleSelectCandidatePreview(cand)}
                                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                                  isPreviewing
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'bg-cyan-600 text-white hover:bg-cyan-500'
                                }`}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                {isPreviewing ? 'Previewing' : 'Preview Move'}
                              </button>
                            </div>

                            <p className="mt-2 leading-relaxed">
                              {teachMe ? cand.teachMeNote : cand.whyStrong}
                            </p>
                            <p className={`mt-1 text-[11px] ${mutedText}`}>
                              <strong>Accomplishes:</strong> {cand.accomplishes}{' '}
                              <strong>Benefit:</strong> {cand.strategicBenefit}
                            </p>
                            <p className={`mt-0.5 text-[11px] ${mutedText}`}>
                              <strong>Opponent Response:</strong> {cand.opponentResponseNote}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 4: KEY MOMENTS & TEACH ME WEAKNESS SUMMARY */}
            {activeTab === 'moments' && (
              <div className="space-y-3 text-xs">
                {!features.keyMoments ? (
                  <TierLockedNotice featureName="Mistake & Opportunity Detection" />
                ) : !report ? (
                  <p className={mutedText}>Scanning critical turning points...</p>
                ) : (
                  <div className="max-h-[430px] space-y-3 overflow-y-auto pr-1">
                    {teachMe && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2">
                        <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-400">
                          <GraduationCap className="h-4 w-4" /> Teach Me: Patterns & Practical Next Advice
                        </p>
                        <div>
                          <p className="font-bold text-amber-300">Recurring Decision Patterns:</p>
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            {report.recurringWeaknesses.map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-bold text-emerald-300">Practical Next-Move Advice:</p>
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            {report.practicalNextAdvice.map((adv, i) => (
                              <li key={i}>{adv}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    {report.keyMoments.length === 0 ? (
                      <div className={`rounded-xl border p-5 text-center ${subSurface}`}>
                        <Shield className="mx-auto h-6 w-6 text-emerald-400" />
                        <p className="mt-2 font-bold">No Major Mistakes or Missed Tactics Found</p>
                        <p className={`mt-1 ${mutedText}`}>
                          Play has been accurate so far—keep checking for forcing captures and safe piece placement.
                        </p>
                      </div>
                    ) : (
                      report.keyMoments.map((km) => (
                        <div key={km.id} className={`rounded-xl border p-3.5 space-y-1.5 ${subSurface}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                                  km.severity === 'critical'
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : km.severity === 'high'
                                      ? 'bg-violet-500/20 text-violet-400'
                                      : 'bg-amber-500/20 text-amber-400'
                                }`}
                              >
                                {km.category}
                              </span>
                              <span className="font-bold">
                                {km.title} ({km.isPlayerMove ? 'Your move' : 'AI move'})
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleJumpToMoment(km)}
                              className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-slate-700"
                            >
                              Inspect Board →
                            </button>
                          </div>

                          <p className="leading-relaxed">{km.explanation}</p>
                          <p className="font-semibold text-emerald-400">
                            How to handle better: {km.howToHandleBetter}
                          </p>
                          {teachMe && (
                            <p className="text-[11px] text-amber-300">
                              Coach Lesson: {km.teachMeTip}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Return Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6 ${
          isLight ? 'border-slate-200 bg-white' : 'border-slate-800 bg-slate-950/85'
        }`}
      >
        <p className={`text-xs ${mutedText}`}>
          Live game paused cleanly at Move {Math.max(1, Math.ceil(moves.length / 2))}. Review moves or previews freely—your trial board stays untouched.
        </p>
        <button
          type="button"
          onClick={onReturnToTrial}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-black text-white shadow hover:bg-emerald-500"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return to Trial</span>
        </button>
      </div>
    </div>
  );
};

const InsightCard: React.FC<{ title: string; body: string; subSurface: string }> = ({
  title,
  body,
  subSurface,
}) => (
  <div className={`rounded-xl border p-3 ${subSurface}`}>
    <p className="text-[11px] font-black uppercase tracking-wider text-cyan-400">{title}</p>
    <p className="mt-1 leading-relaxed">{body}</p>
  </div>
);

const TierLockedNotice: React.FC<{ featureName: string }> = ({ featureName }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-center text-xs">
    <Lock className="h-6 w-6 text-amber-400" />
    <p className="mt-2 font-black text-amber-300">{featureName} — Pro Feature</p>
    <p className="mt-1 max-w-md text-slate-300">
      Your administrator has configured this Sovereign Analysis tool for Pro members. Upgrade your account to unlock full breakdowns.
    </p>
  </div>
);
