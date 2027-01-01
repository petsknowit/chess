import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Download,
  FileText,
  Flag,
  GraduationCap,
  HelpCircle,
  Layers,
  Play,
  RotateCcw,
  RotateCw,
  Scale,
  Shield,
  Sparkles,
  Swords,
  Target,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  XCircle,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { FeatureLockGate } from './FeatureLockGate.tsx';
import { PlayingStyleAssessment } from './PlayingStyleAssessment.tsx';
import { academyApi } from '../../lib/api.ts';
import { buildOpeningPgn, buildStudySheetText, downloadTextFile } from '../../lib/repertoireExport.ts';
import { computeStyleMatch, getOpeningBreakdown } from '../../chess/openingBreakdowns.ts';
import {
  applyMoveToLastMovedPieces,
  EMPTY_LAST_MOVED_PIECES,
  syncLastMovedWithPosition,
  type LastMovedPieces,
} from '../../chess/lastMovedPieces.ts';
import type {
  AcademyUser,
  BoardArrow,
  BoardPreferences,
  ColorSide,
  Opening,
  OpeningBreakdown,
  PlayingStyleProfile,
} from '../../chess/types.ts';

interface OpeningBreakdownViewProps {
  opening: Opening;
  allOpenings: Opening[];
  preferences: BoardPreferences;
  user: AcademyUser | null;
  canPractice: boolean;
  onBack: () => void;
  onStartMode: (openingId: string, mode: 'learn' | 'memory' | 'quiz' | 'play') => void;
  onOpenBreakdown: (openingId: string) => void;
  onSavePlayingStyle?: (profile: PlayingStyleProfile) => void;
}

type DemoSource = {
  id: string;
  kind: 'mainline' | 'variation' | 'mistake' | 'example';
  label: string;
  moves: string[];
  note?: string;
  turningPointMove?: number;
};

const NAV_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'board', label: 'Board Explorer' },
  { id: 'strategy', label: 'Strategy' },
  { id: 'pros-cons', label: 'Pros & Cons' },
  { id: 'who', label: 'Who Should Play' },
  { id: 'middlegame', label: 'Middlegame' },
  { id: 'mistakes', label: 'Mistakes' },
  { id: 'variations', label: 'Variations' },
  { id: 'example', label: 'Example Line' },
  { id: 'compare', label: 'Compare' },
  { id: 'roadmap', label: 'Learning Path' },
] as const;

function formatMoveList(moves: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const num = Math.floor(i / 2) + 1;
    parts.push(`${num}.${moves[i]}${moves[i + 1] ? ` ${moves[i + 1]}` : ''}`);
  }
  return parts.join(' ');
}

function buildDemoPositions(moves: string[]): {
  fens: string[];
  lastMoves: ({ from: string; to: string } | null)[];
  lastMovedPieces: LastMovedPieces[];
  sanPlayed: (string | null)[];
} {
  const chess = new Chess();
  const fens: string[] = [chess.fen()];
  const lastMoves: ({ from: string; to: string } | null)[] = [null];
  const lastMovedPieces: LastMovedPieces[] = [EMPTY_LAST_MOVED_PIECES];
  const sanPlayed: (string | null)[] = [null];
  let tracked: LastMovedPieces = EMPTY_LAST_MOVED_PIECES;

  for (const san of moves) {
    try {
      const m = chess.move(san);
      if (!m) break;
      tracked = syncLastMovedWithPosition(
        chess,
        applyMoveToLastMovedPieces(tracked, {
          color: m.color,
          from: m.from,
          to: m.to,
          flags: m.flags,
        })
      );
      fens.push(chess.fen());
      lastMoves.push({ from: m.from, to: m.to });
      lastMovedPieces.push(tracked);
      sanPlayed.push(m.san);
    } catch {
      break;
    }
  }
  return { fens, lastMoves, lastMovedPieces, sanPlayed };
}

function DifficultyMeter({ rating }: { rating: number }) {
  return (
    <div className="inline-flex items-center gap-1" aria-label={`Difficulty ${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className={`w-2.5 h-2.5 rounded-sm ${
            n <= rating ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-700'
          }`}
        />
      ))}
      <span className="ml-1.5 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
        {rating}/5
      </span>
    </div>
  );
}

export const OpeningBreakdownView: React.FC<OpeningBreakdownViewProps> = ({
  opening,
  allOpenings,
  preferences,
  user,
  canPractice,
  onBack,
  onStartMode,
  onOpenBreakdown,
  onSavePlayingStyle,
}) => {
  const [breakdown, setBreakdown] = useState<OpeningBreakdown | null>(() => getOpeningBreakdown(opening.id));
  const [loading, setLoading] = useState(false);
  const [viewsCount, setViewsCount] = useState<number | null>(null);
  const [orientation, setOrientation] = useState<ColorSide>(opening.side === 'Black' ? 'b' : 'w');
  const [activeSection, setActiveSection] = useState<string>('overview');
  const [showStyleModal, setShowStyleModal] = useState(false);
  const [expandedMistake, setExpandedMistake] = useState<number | null>(0);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const mainlineMoves = useMemo(() => {
    const firstVar = opening.variations?.[0];
    return firstVar ? firstVar.moves.map((m) => m.san) : [];
  }, [opening]);

  const mainlineAnnotations = useMemo(() => {
    return opening.variations?.[0]?.moves ?? [];
  }, [opening]);

  const [demoSource, setDemoSource] = useState<DemoSource>({
    id: 'mainline',
    kind: 'mainline',
    label: opening.variations?.[0]?.name || `${opening.name} Mainline`,
    moves: mainlineMoves,
    note: opening.variations?.[0]?.objective || '',
  });
  const [ply, setPly] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setOrientation(opening.side === 'Black' ? 'b' : 'w');
    const localFallback = getOpeningBreakdown(opening.id);
    setBreakdown(localFallback);
    const nextMainMoves = opening.variations?.[0]?.moves.map((m) => m.san) ?? [];
    setDemoSource({
      id: 'mainline',
      kind: 'mainline',
      label: opening.variations?.[0]?.name || `${opening.name} Mainline`,
      moves: nextMainMoves,
      note: opening.variations?.[0]?.objective || '',
    });
    setPly(0);
    setExpandedMistake(0);

    academyApi
      .getOpeningBreakdown(opening.id)
      .then((res) => {
        if (!cancelled && res?.breakdown) {
          setBreakdown(res.breakdown);
          setViewsCount(res.viewsCount);
        }
      })
      .catch(() => {
        // Fallback already loaded from bundled verified breakdown data
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [opening.id, opening.name, opening.side, opening.variations]);

  const demoData = useMemo(() => buildDemoPositions(demoSource.moves), [demoSource.moves]);
  const safePly = Math.min(ply, Math.max(0, demoData.fens.length - 1));
  const currentFen = demoData.fens[safePly];
  const currentLastMove = demoData.lastMoves[safePly];
  const currentLastMovedPieces = demoData.lastMovedPieces[safePly];
  const activeAnnotation =
    demoSource.kind === 'mainline' && safePly > 0 ? mainlineAnnotations[safePly - 1] ?? null : null;

  const recommendedArrows: BoardArrow[] = useMemo(() => {
    if (activeAnnotation?.arrows && activeAnnotation.arrows.length > 0) {
      return activeAnnotation.arrows;
    }
    return [];
  }, [activeAnnotation]);

  const styleMatch = useMemo(
    () => (breakdown ? computeStyleMatch(user?.playingStyle, breakdown) : null),
    [user?.playingStyle, breakdown]
  );

  const mastery = user?.mastery?.[opening.id];

  const loadDemo = (source: DemoSource, targetPly = 0, shouldScroll = true) => {
    setDemoSource(source);
    setPly(Math.min(targetPly, source.moves.length));
    if (shouldScroll && boardRef.current) {
      boardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const launchMode = (mode: 'learn' | 'memory' | 'quiz' | 'play') => {
    academyApi.trackBreakdownPractice(opening.id).catch(() => {});
    onStartMode(opening.id, mode);
  };

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const el = document.getElementById(`breakdown-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!breakdown) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-amber-500 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Opening Library
        </button>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <BookOpen className="w-8 h-8 text-amber-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Strategy guide loading
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {loading ? 'Fetching breakdown details…' : 'No breakdown guide is available for this opening yet.'}
          </p>
        </div>
      </div>
    );
  }

  const openingById = new Map(allOpenings.map((o) => [o.id, o]));
  const learningSteps = [
    { step: 1, title: 'Read Strategy Overview', desc: 'Understand the identity and core goals above.', done: true, action: () => scrollToSection('overview'), label: 'Read' },
    { step: 2, title: 'Study Mainline Moves', desc: 'Step through key moves on the interactive board.', done: false, action: () => scrollToSection('board'), label: 'Explore' },
    { step: 3, title: 'Review Common Mistakes', desc: 'See 5 traps to avoid before practicing.', done: false, action: () => scrollToSection('mistakes'), label: 'Inspect' },
    { step: 4, title: 'Interactive Opening Tutorial', desc: 'Guided move-by-move board lesson.', done: Boolean(mastery?.lessonCompleted), action: () => launchMode('learn'), label: canPractice ? 'Start Lesson' : 'Unlock' },
    { step: 5, title: 'Explore Key Variations', desc: 'Compare side lines and choose your favorite.', done: (mastery?.variationsCompleted?.length ?? 0) > 0, action: () => scrollToSection('variations'), label: 'View Lines' },
    { step: 6, title: 'Memory Sequence Drill', desc: 'Recall the opening without hints.', done: (mastery?.memoryAccuracy ?? 0) >= 70, action: () => launchMode('memory'), label: canPractice ? 'Start Drill' : 'Unlock' },
    { step: 7, title: 'Opening Strategy Quiz', desc: 'Check your understanding of plans and traps.', done: (mastery?.quizScore ?? 0) >= 60, action: () => launchMode('quiz'), label: canPractice ? 'Take Quiz' : 'Unlock' },
    { step: 8, title: 'Practice Against AI', desc: 'Play the resulting middlegame positions live.', done: (mastery?.practiceGames ?? 0) > 0, action: () => launchMode('play'), label: canPractice ? 'Play AI' : 'Unlock' },
    { step: 9, title: 'Track Mastery Progress', desc: 'Reading this guide never inflates mastery scores.', done: (mastery?.masteryScore ?? 0) >= 85, action: onBack, label: mastery ? `${mastery.masteryScore}% Mastery` : 'Library' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-5 pb-16">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-slate-200 dark:border-slate-800 mb-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-amber-500 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Opening Library
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mobile section jump */}
          <select
            aria-label="Jump to guide section"
            value={activeSection}
            onChange={(e) => scrollToSection(e.target.value)}
            className="lg:hidden rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            {NAV_SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => launchMode('learn')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
          >
            <GraduationCap className="w-4 h-4" />
            {canPractice ? 'Start Tutorial' : 'Preview Tutorial'}
          </button>
        </div>
      </div>

      {/* Gated: Export PGN & Study Sheet */}
      <div className="mb-4">
        <FeatureLockGate featureId="repertoire_export" compact>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${opening.id}.pgn`,
                  buildOpeningPgn(opening, breakdown),
                  'application/x-chess-pgn;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-amber-500" /> Export PGN
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${opening.id}-study-sheet.txt`,
                  buildStudySheetText(opening, breakdown)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <FileText className="h-3.5 w-3.5 text-amber-500" /> Study Sheet
            </button>
          </div>
        </FeatureLockGate>
      </div>

      <div className="lg:grid lg:grid-cols-[200px_1fr] lg:gap-7 items-start">
        {/* Sticky Desktop Section Nav */}
        <aside className="hidden lg:block sticky top-20 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2.5 mb-2">
            Strategy Guide
          </div>
          {NAV_SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToSection(s.id)}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-sm transition-colors ${
                activeSection === s.id
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              {s.label}
            </button>
          ))}
        </aside>

        {/* Main Content */}
        <main className="space-y-7 min-w-0">
          {/* 1. Opening Overview */}
          <section
            id="breakdown-overview"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                  <span>{opening.eco}</span>
                  <span>·</span>
                  <span>{opening.category}</span>
                  <span>·</span>
                  <span>{opening.side}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1 tracking-tight">
                  {opening.name}
                </h1>
                {breakdown.alternativeNames.length > 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Also known as: {breakdown.alternativeNames.join(', ')}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:items-end gap-1">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Beginner Difficulty
                </span>
                <DifficultyMeter rating={breakdown.difficultyRating} />
                {viewsCount !== null && viewsCount > 0 && (
                  <span className="text-[11px] tabular-nums text-slate-400">
                    {viewsCount.toLocaleString()} guide reads
                  </span>
                )}
              </div>
            </div>

            {/* Key Quick Specs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4 border-b border-slate-200 dark:border-slate-800 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Playing Style</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 leading-snug">
                  {breakdown.playingStyle}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Est. Study Time</div>
                <div className="font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5 inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  {breakdown.estimatedLearningMinutes} min
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Core Moves</div>
                <div className="font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {breakdown.essentialMovesCount} moves to start
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Memorization</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {breakdown.whoShouldPlay.memorizationLoad}
                </div>
              </div>
            </div>

            {mainlineMoves.length > 0 && (
              <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 font-mono text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                <span className="font-sans font-semibold text-slate-500 dark:text-slate-400 mr-2 uppercase text-[11px] tracking-wider">
                  Mainline
                </span>
                {formatMoveList(mainlineMoves.slice(0, 12))}
              </div>
            )}

            <div className="mt-5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-500" />
                What Is This Opening All About?
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300 mt-2">
                {breakdown.whatIsItAbout}
              </p>
            </div>
          </section>

          {/* 8. Interactive Chessboard Explanations */}
          <section
            id="breakdown-board"
            ref={boardRef}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-6 scroll-mt-20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-amber-500" />
                  Interactive Position Explorer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Viewing: <span className="font-semibold text-slate-700 dark:text-slate-200">{demoSource.label}</span>
                  {demoSource.kind === 'mistake' && ' (Trap / Mistake Demo)'}
                  {demoSource.kind === 'example' && ' (Study Line Replay)'}
                </p>
              </div>
              {demoSource.id !== 'mainline' && (
                <button
                  type="button"
                  onClick={() =>
                    loadDemo(
                      {
                        id: 'mainline',
                        kind: 'mainline',
                        label: opening.variations?.[0]?.name || `${opening.name} Mainline`,
                        moves: mainlineMoves,
                        note: opening.variations?.[0]?.objective || '',
                      },
                      0,
                      false
                    )
                  }
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  Reset to Mainline
                </button>
              )}
            </div>

            <div className="grid md:grid-cols-[minmax(0,380px)_1fr] gap-5 items-start">
              <div className="w-full max-w-[380px] mx-auto md:mx-0">
                <ChessBoard
                  fen={currentFen}
                  orientation={orientation}
                  interactive={false}
                  preferences={preferences}
                  lastMove={currentLastMove}
                  lastMovedPieces={currentLastMovedPieces}
                  recommendedArrows={recommendedArrows}
                  highlightSquares={activeAnnotation?.highlightSquares || []}
                />
                {/* Compact Controls */}
                <div className="grid grid-cols-4 gap-1.5 mt-3">
                  <button
                    type="button"
                    onClick={() => setPly(0)}
                    disabled={safePly === 0}
                    className="flex items-center justify-center gap-1 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:border-amber-500/50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Start
                  </button>
                  <button
                    type="button"
                    onClick={() => setPly((p) => Math.max(0, p - 1))}
                    disabled={safePly === 0}
                    className="flex items-center justify-center gap-1 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:border-amber-500/50"
                  >
                    <ChevronLeft className="w-4 h-4" /> Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setPly((p) => Math.min(demoData.fens.length - 1, p + 1))}
                    disabled={safePly >= demoData.fens.length - 1}
                    className="flex items-center justify-center gap-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold disabled:opacity-40"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                    className="flex items-center justify-center gap-1 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500/50"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Flip
                  </button>
                </div>
              </div>

              <div className="space-y-4 min-w-0">
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    <span className="tabular-nums">
                      {safePly === 0
                        ? 'Starting Position'
                        : `Move ${Math.ceil(safePly / 2)}${safePly % 2 === 1 ? '.' : '...'} ${demoData.sanPlayed[safePly]}`}
                    </span>
                    <span className="tabular-nums">
                      Ply {safePly}/{Math.max(0, demoData.fens.length - 1)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {activeAnnotation
                      ? activeAnnotation.whyThisMove
                      : demoSource.turningPointMove && safePly >= demoSource.turningPointMove
                        ? `Turning point reached! ${demoSource.note || ''}`
                        : demoSource.note || 'Use Next and Back to inspect how pieces coordinate in this line.'}
                  </p>
                  {activeAnnotation?.strategicObjective && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-amber-600 dark:text-amber-400">Goal: </span>
                      {activeAnnotation.strategicObjective}
                    </div>
                  )}
                </div>

                {/* Clickable Move List */}
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                    Moves (click any move to jump)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {demoData.sanPlayed.slice(1).map((san, idx) => {
                      const target = idx + 1;
                      const isCurrent = target === safePly;
                      return (
                        <button
                          key={`${demoSource.id}-${target}-${san}`}
                          type="button"
                          onClick={() => setPly(target)}
                          className={`px-2 py-1 rounded text-xs font-mono tabular-nums transition-colors ${
                            isCurrent
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                          {san}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 2. The Strategy Behind This Opening */}
          <section
            id="breakdown-strategy"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-5"
          >
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-amber-500" />
              The Strategy Behind This Opening
            </h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  White’s Game Plan
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {breakdown.strategy.whitePlan}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Black’s Game Plan
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {breakdown.strategy.blackPlan}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Key Central Squares</div>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {breakdown.strategy.centralSquares.map((sq) => (
                    <span
                      key={sq}
                      className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-xs font-semibold"
                    >
                      {sq}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Development Order</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.strategy.developmentOrder}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Where Pieces Belong</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.strategy.piecePlacement}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Attack Timing</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.strategy.attackTiming}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Castling & King Safety</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.strategy.castlingAndKingSafety}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Pawn Structure</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.strategy.pawnStructure}</p>
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-4 text-sm">
              <div className="font-bold text-amber-800 dark:text-amber-300">Long-Term Objective</div>
              <p className="text-amber-900/90 dark:text-amber-100/90 mt-1 leading-relaxed">
                {breakdown.strategy.longTermObjectives}
              </p>
            </div>
          </section>

          {/* 3. Advantages & Disadvantages */}
          <section
            id="breakdown-pros-cons"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20"
          >
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Scale className="w-5 h-5 text-amber-500" />
              Advantages & Disadvantages
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
                <h3 className="text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 mb-2.5">
                  <ThumbsUp className="w-4 h-4" /> Strengths
                </h3>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                  {breakdown.advantages.map((adv, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{adv}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50/50 dark:bg-rose-950/20 p-4">
                <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5 mb-2.5">
                  <ThumbsDown className="w-4 h-4" /> Real Drawbacks
                </h3>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                  {breakdown.disadvantages.map((dis, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{dis}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* 4 & 12. Who Should Play + Personalized Match */}
          <section
            id="breakdown-who"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-5"
          >
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              Who Should Play This Opening?
            </h2>

            <div className="grid sm:grid-cols-3 gap-3 text-sm">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">Beginner Friendly</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {breakdown.whoShouldPlay.beginnerFriendly ? 'Yes — Great starter' : 'Better after basics'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">Memorization Load</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {breakdown.whoShouldPlay.memorizationLoad}
                </div>
              </div>
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">Mistake Forgiveness</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {breakdown.whoShouldPlay.mistakeForgiveness}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Ideal Player</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.whoShouldPlay.idealPlayer}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Recommended For</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.whoShouldPlay.recommendedFor}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Playing Preference</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.whoShouldPlay.stylePreference}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Consider Instead</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{breakdown.whoShouldPlay.considerInstead}</p>
              </div>
            </div>

            {/* Personalized Match Card */}
            <div className="rounded-lg border border-amber-500/30 bg-slate-50 dark:bg-slate-800/50 p-4 flex flex-wrap items-center justify-between gap-4">
              {styleMatch ? (
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Personalized Style Match
                    </span>
                    <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {styleMatch.score}% · {styleMatch.label}
                    </span>
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                    {styleMatch.reasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    See if this opening fits your personal style
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Answer 4 quick questions to unlock match scores across all 38 openings.
                  </p>
                </div>
              )}
              {onSavePlayingStyle && (
                <button
                  type="button"
                  onClick={() => setShowStyleModal(true)}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
                >
                  {styleMatch ? 'Retake Style Quiz' : 'Find My Style'}
                </button>
              )}
            </div>
          </section>

          {/* 5. Typical Middlegame Plans */}
          <section
            id="breakdown-middlegame"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-4"
          >
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Swords className="w-5 h-5 text-amber-500" />
              Typical Middlegame Plans
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Plans for White</h3>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                  {breakdown.middlegamePlans.white.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Plans for Black</h3>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-4">
                  {breakdown.middlegamePlans.black.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 text-sm pt-2">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Common Pawn Breaks</div>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5 font-mono text-xs">
                  {breakdown.middlegamePlans.pawnBreaks.join(' · ')}
                </p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Key Exchanges</div>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  {breakdown.middlegamePlans.typicalExchanges}
                </p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">Weaknesses to Target</div>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  {breakdown.middlegamePlans.weaknessesToTarget}
                </p>
              </div>
            </div>
          </section>

          {/* 6. Mistakes to Avoid */}
          <section
            id="breakdown-mistakes"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-3"
          >
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Mistakes to Avoid
            </h2>
            {breakdown.mistakesToAvoid.map((m, idx) => {
              const isOpen = expandedMistake === idx;
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedMistake(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400">
                        0{idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {m.title}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 shrink-0">{isOpen ? 'Hide' : 'Details'}</span>
                  </button>
                  {isOpen && (
                    <div className="p-4 space-y-2.5 text-sm border-t border-slate-200 dark:border-slate-700">
                      {m.badMove && (
                        <div className="text-xs font-mono text-rose-600 dark:text-rose-400">
                          Watch out for: {m.badMove}
                        </div>
                      )}
                      <p className="text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-slate-900 dark:text-white">Why it hurts: </span>
                        {m.whyBad}
                      </p>
                      {m.opponentPunishment && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-rose-600 dark:text-rose-400">Opponent punishment: </span>
                          {m.opponentPunishment}
                        </p>
                      )}
                      {m.howToAvoid && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">How to avoid: </span>
                          {m.howToAvoid}
                        </p>
                      )}
                      {m.demoMoves && m.demoMoves.length > 0 && (() => {
                        const demoMoves = m.demoMoves;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              loadDemo(
                                {
                                  id: `mistake-${idx}`,
                                  kind: 'mistake',
                                  label: m.title,
                                  moves: demoMoves,
                                  note: `${m.whyBad}${m.opponentPunishment ? ` Punishment: ${m.opponentPunishment}` : ''}`,
                                },
                                demoMoves.length
                              )
                            }
                            className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Show Trap on Board
                          </button>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* 7. Important Variations */}
          <section
            id="breakdown-variations"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-4"
          >
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-amber-500" />
              Important Variations
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              {breakdown.variationGuides.map((v, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{v.name}</h3>
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        {v.difficulty}
                        {v.beginnerRecommended ? ' · Starter Pick' : ''}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5">
                      {formatMoveList(v.moves)}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">{v.difference}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Goal: </span>
                      {v.objective}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      <div>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">Pros: </span>
                        <span className="text-slate-600 dark:text-slate-300">{v.pros}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-rose-600 dark:text-rose-400">Cons: </span>
                        <span className="text-slate-600 dark:text-slate-300">{v.cons}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      loadDemo(
                        {
                          id: `var-${idx}`,
                          kind: 'variation',
                          label: v.name,
                          moves: v.moves,
                          note: v.objective,
                        },
                        Math.min(6, v.moves.length)
                      )
                    }
                    className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:border-amber-500 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 text-amber-500" />
                    Load on Board
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 9. Example Game or Study Line */}
          {breakdown.exampleGame && (
            <section
              id="breakdown-example"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  {breakdown.exampleGame.isHistorical ? 'Verified Historical Game' : 'Illustrative Study Line'}
                </h2>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {breakdown.exampleGame.isHistorical ? 'Historical Match' : 'Teaching Blueprint'}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {breakdown.exampleGame.title}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {breakdown.exampleGame.players} · {breakdown.exampleGame.event}
                {breakdown.exampleGame.year ? ` (${breakdown.exampleGame.year})` : ''}
                {breakdown.exampleGame.result ? ` · ${breakdown.exampleGame.result}` : ''}
              </div>
              <div className="font-mono text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-700 dark:text-slate-300">
                {formatMoveList(breakdown.exampleGame.moves)}
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-amber-600 dark:text-amber-400">Key Lesson: </span>
                {breakdown.exampleGame.keyLesson}
              </p>
              <button
                type="button"
                onClick={() =>
                  loadDemo(
                    {
                      id: 'example-game',
                      kind: 'example',
                      label: breakdown.exampleGame!.title,
                      moves: breakdown.exampleGame!.moves,
                      note: breakdown.exampleGame!.keyLesson,
                      turningPointMove: breakdown.exampleGame!.turningPointMove,
                    },
                    breakdown.exampleGame!.turningPointMove
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Jump to Turning Point (Ply {breakdown.exampleGame.turningPointMove})
              </button>
            </section>
          )}

          {/* 11. How Does This Opening Compare? */}
          {breakdown.comparisons.length > 0 && (
            <section
              id="breakdown-compare"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-4"
            >
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-amber-500" />
                How Does This Opening Compare?
              </h2>
              <div className="grid md:grid-cols-2 gap-4">
                {breakdown.comparisons.map((cmp) => {
                  const target = openingById.get(cmp.openingId);
                  return (
                    <div
                      key={cmp.openingId}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 dark:text-white text-sm">
                          vs. {target?.name || cmp.openingId}
                        </div>
                        {target && (
                          <button
                            type="button"
                            onClick={() => onOpenBreakdown(target.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                          >
                            View Guide <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">Similar: </span>
                        {cmp.similarity}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">Different: </span>
                        {cmp.difference}
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        <div>More Aggressive: <span className="font-semibold text-slate-800 dark:text-slate-200">{cmp.moreAggressive}</span></div>
                        <div>Easier Starter: <span className="font-semibold text-slate-800 dark:text-slate-200">{cmp.easierForBeginners}</span></div>
                        <div>More Theory: <span className="font-semibold text-slate-800 dark:text-slate-200">{cmp.moreMemorization}</span></div>
                        <div>More Positional: <span className="font-semibold text-slate-800 dark:text-slate-200">{cmp.morePositional}</span></div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {breakdown.prerequisites.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                  <span className="font-semibold text-slate-900 dark:text-white">Helpful Prerequisites: </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {breakdown.prerequisites.join(' · ')}
                  </span>
                </div>
              )}

              {breakdown.nextOpenings.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Learn Next:</span>
                  {breakdown.nextOpenings.map((nextId) => {
                    const nextOp = openingById.get(nextId);
                    if (!nextOp) return null;
                    return (
                      <button
                        key={nextId}
                        type="button"
                        onClick={() => onOpenBreakdown(nextId)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-amber-500 text-slate-800 dark:text-slate-200 font-medium transition-colors"
                      >
                        {nextOp.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 13. Connected 9-Step Learning Path */}
          <section
            id="breakdown-roadmap"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 scroll-mt-20 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Flag className="w-5 h-5 text-amber-500" />
                9-Step Mastery Path
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Reading this guide teaches concepts — practice earns mastery.
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {learningSteps.map((item) => (
                <div
                  key={item.step}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-3.5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold tabular-nums text-amber-600 dark:text-amber-400">
                        Step {item.step}
                      </span>
                      {item.done && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={item.action}
                    className="self-start inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    {item.label} <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Bottom Action CTA */}
          <div className="rounded-xl border border-amber-500/30 bg-slate-900 text-white p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold">Ready to put the {opening.name} into action?</h3>
              <p className="text-sm text-slate-300 mt-0.5">
                Start the interactive tutorial, drill key moves from memory, or test your ideas vs AI.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => launchMode('learn')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors"
              >
                <GraduationCap className="w-4 h-4" /> Learn Tutorial
              </button>
              <button
                type="button"
                onClick={() => launchMode('memory')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 hover:border-amber-400 text-sm font-semibold transition-colors"
              >
                <Brain className="w-4 h-4" /> Memory Drill
              </button>
              <button
                type="button"
                onClick={() => launchMode('play')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 hover:border-amber-400 text-sm font-semibold transition-colors"
              >
                <Shield className="w-4 h-4" /> Play vs AI
              </button>
            </div>
          </div>
        </main>
      </div>

      {showStyleModal && onSavePlayingStyle && (
        <PlayingStyleAssessment
          isModal
          initialProfile={user?.playingStyle}
          onSave={onSavePlayingStyle}
          onClose={() => setShowStyleModal(false)}
        />
      )}
    </div>
  );
};
