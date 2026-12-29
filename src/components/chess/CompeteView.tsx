import React, { useCallback, useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Award,
  Calendar,
  Check,
  ChevronLeft,
  Clock,
  Coins,
  Copy,
  Crown,
  Download,
  Flag,
  Flame,
  HelpCircle,
  Lock,
  Play,
  Shield,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { academyApi, api } from '../../lib/api.ts';
import { getRankForXp, playChessSound } from '../../chess/ranks.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { AvatarDisplay } from './AvatarDisplay.tsx';
import { ChessBoard } from './ChessBoard.tsx';
import type { AcademyUser, FriendChallenge, LeaderboardEntry, Opening } from '../../chess/types.ts';

interface CompeteViewProps {
  user: AcademyUser;
  openings: Opening[];
  isGuest?: boolean;
  onRequireAuth?: (reason: string) => void;
  onOpenCheckout?: () => void;
  onPointsUpdated?: (newBalance?: number) => void;
  onToast?: (msg: string) => void;
}

type CompeteTab = 'tournaments' | 'standings' | 'duels';
type DivisionFilter = 'All' | 'Beginner' | 'Intermediate' | 'Advanced';

type TournamentSummary = Awaited<ReturnType<typeof api.getTournaments>>['tournaments'][number];
type TournamentDetailRes = Awaited<ReturnType<typeof api.getTournamentDetail>>;
type StartedRunRes = Awaited<ReturnType<typeof api.startTournamentRun>>;

function formatDurationMs(ms: number): string {
  if (!ms || ms <= 0) return '—';
  const secs = Math.floor(ms / 1000);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function formatTypeLabel(type: string): string {
  const map: Record<string, string> = {
    daily_puzzle: 'Daily Puzzle',
    weekly_puzzles: 'Weekly Championship',
    opening_knowledge: 'Opening Theory',
    checkmate_challenge: 'Checkmate Hunt',
    tactical_challenge: 'Tactical Duel',
    ai_practice: 'AI Sparring Cup',
    seasonal_event: 'Seasonal Event',
  };
  return map[type] || 'Tournament';
}

export const CompeteView: React.FC<CompeteViewProps> = ({
  user,
  openings,
  isGuest = false,
  onRequireAuth,
  onOpenCheckout,
  onPointsUpdated,
  onToast,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';

  const [mainTab, setMainTab] = useState<CompeteTab>('tournaments');
  const [statusFilter, setStatusFilter] = useState<'active' | 'scheduled' | 'ended' | 'all'>('active');

  // Tournaments state
  const [loadingTours, setLoadingTours] = useState(true);
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [userDivision, setUserDivision] = useState<{
    division: 'Beginner' | 'Intermediate' | 'Advanced';
    avgSkill: number;
    xp: number;
    openingsMastered: number;
  } | null>(null);

  // Selected tournament detail
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TournamentDetailRes | null>(null);
  const [lbDivision, setLbDivision] = useState<DivisionFilter>('All');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Active competitive round play state
  const [activeRun, setActiveRun] = useState<StartedRunRes | null>(null);
  const [qIdx, setQIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [chessInstance, setChessInstance] = useState<Chess>(new Chess());
  const [boardFen, setBoardFen] = useState('');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hintsUsedThisQ, setHintsUsedThisQ] = useState(0);
  const [hintText, setHintText] = useState<string | null>(null);
  const [liveScore, setLiveScore] = useState(0);
  const [questionStatus, setQuestionStatus] = useState<{
    completed: boolean;
    correct: boolean;
    explanation: string;
    solutionMoves?: string[];
  } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [roundSummary, setRoundSummary] = useState<Awaited<ReturnType<typeof api.finishTournamentRun>> | null>(null);

  // Existing Global Standings & Friend Duels state
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [challenges, setChallenges] = useState<FriendChallenge[]>([]);
  const [sortBy, setSortBy] = useState<'xp' | 'openingsMastered' | 'streakDays' | 'puzzleAccuracy' | 'weeklyPoints'>('xp');
  const [selectedOpId, setSelectedOpId] = useState<string>(openings[0]?.id || 'italian_game');
  const [mode, setMode] = useState<FriendChallenge['mode']>('accuracy_duel');
  const [targetScore, setTargetScore] = useState(88);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTournaments = useCallback(async () => {
    try {
      setLoadingTours(true);
      const res = await api.getTournaments();
      setTournaments(res.tournaments);
      setUserDivision(res.userDivision);
    } catch (err) {
      console.error('Failed to load tournaments:', err);
    } finally {
      setLoadingTours(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string, div: DivisionFilter) => {
    try {
      const res = await api.getTournamentDetail(id, div);
      setDetail(res);
    } catch (err) {
      console.error('Failed to load tournament detail:', err);
    }
  }, []);

  useEffect(() => {
    void loadTournaments();
    academyApi.getLeaderboards().then((r) => setEntries(r.entries)).catch(() => {});
    academyApi.getChallenges().then((r) => setChallenges(r.challenges)).catch(() => {});
  }, [loadTournaments, user.id]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId, lbDivision);
    }
  }, [selectedId, lbDivision, loadDetail]);

  // Round timer
  useEffect(() => {
    if (!activeRun || roundSummary) return;
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeRun, roundSummary]);

  const handleRegister = async (tournamentId: string) => {
    if (isGuest) {
      onRequireAuth?.('Sign in with Google, iCloud, or email to enter tournaments and compete in your skill division.');
      return;
    }
    try {
      setBusyAction('register');
      const res = await api.registerTournament(tournamentId);
      onToast?.(`Registered in ${res.division} Division!`);
      await loadTournaments();
      await loadDetail(tournamentId, res.division);
      setLbDivision(res.division);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to register';
      if (msg.toLowerCase().includes('pro') && onOpenCheckout) {
        onOpenCheckout();
      } else {
        onToast?.(msg);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const initQuestionBoard = (challenge: StartedRunRes['challenges'][number]) => {
    const c = new Chess(challenge.fen);
    setChessInstance(c);
    setBoardFen(c.fen());
    setStepIdx(0);
    setLastMove(null);
    setHintsUsedThisQ(0);
    setHintText(null);
    setQuestionStatus(null);
  };

  const handleStartRound = async (tournamentId: string) => {
    if (isGuest) {
      onRequireAuth?.('Sign in to start a timed tournament round.');
      return;
    }
    try {
      setBusyAction('start');
      const res = await api.startTournamentRun(tournamentId);
      setActiveRun(res);
      setQIdx(0);
      setLiveScore(0);
      setElapsedSec(0);
      setRoundSummary(null);
      if (res.challenges[0]) {
        initQuestionBoard(res.challenges[0]);
      }
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Could not start tournament round');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTournamentMove = (from: string, to: string, promotion?: string): boolean => {
    if (!activeRun || questionStatus?.completed || busyAction === 'step') return false;
    const challenge = activeRun.challenges[qIdx];
    if (!challenge) return false;

    const testClone = new Chess(chessInstance.fen());
    const moveObj = testClone.move({ from, to, promotion: promotion || 'q' });
    if (!moveObj) return false;

    // Optimistic apply & audio
    chessInstance.move({ from, to, promotion: promotion || 'q' });
    setBoardFen(chessInstance.fen());
    setLastMove({ from, to });
    if (user.preferences.soundEnabled) {
      playChessSound(moveObj.captured ? 'capture' : 'move');
    }

    setBusyAction('step');
    void api
      .submitTournamentStep(selectedId!, activeRun.runId, {
        questionIndex: qIdx,
        stepIndex: stepIdx,
        playedSan: moveObj.san,
        hintsUsed: hintsUsedThisQ,
      })
      .then((res) => {
        setLiveScore(res.totalScore);
        if (!res.stepCorrect) {
          // Wrong move completes this board
          setQuestionStatus({
            completed: true,
            correct: false,
            explanation: res.explanation || `Strongest move was ${res.solutionMoves?.join(' ') || 'different'}.`,
            solutionMoves: res.solutionMoves,
          });
          return;
        }

        if (res.questionCompleted) {
          if (user.preferences.soundEnabled) playChessSound('success');
          setQuestionStatus({
            completed: true,
            correct: true,
            explanation: res.explanation || 'Accurate tactical solution!',
            solutionMoves: res.solutionMoves,
          });
        } else if (res.opponentReplySan) {
          window.setTimeout(() => {
            const rep = chessInstance.move(res.opponentReplySan!);
            setBoardFen(chessInstance.fen());
            if (rep) setLastMove({ from: rep.from, to: rep.to });
            setStepIdx(res.nextStepIndex);
          }, 350);
        }
      })
      .catch((err: unknown) => {
        onToast?.(err instanceof Error ? err.message : 'Move verification error');
      })
      .finally(() => {
        setBusyAction(null);
      });

    return true;
  };

  const handleAdvanceOrFinish = async () => {
    if (!activeRun || !selectedId) return;
    if (qIdx + 1 < activeRun.challenges.length) {
      const nextIndex = qIdx + 1;
      setQIdx(nextIndex);
      initQuestionBoard(activeRun.challenges[nextIndex]);
      return;
    }

    // Finish round
    try {
      setBusyAction('finish');
      const finishRes = await api.finishTournamentRun(selectedId, activeRun.runId);
      setRoundSummary(finishRes);
      if (finishRes.pointsAwarded > 0) {
        onPointsUpdated?.();
      }
      await loadDetail(selectedId, lbDivision);
      await loadTournaments();
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Failed to submit round');
    } finally {
      setBusyAction(null);
    }
  };

  const handleClaimReward = async (tournamentId: string) => {
    try {
      setBusyAction('claim');
      const res = await api.claimTournamentReward(tournamentId);
      onToast?.(
        `Claimed Rank #${res.rank} prize: +${res.xpAwarded} XP & +${res.pointsAwarded} Points${
          res.unlockedCosmetic ? ' + Cosmetic Unlock!' : ''
        }`
      );
      onPointsUpdated?.();
      await loadDetail(tournamentId, lbDivision);
      await loadTournaments();
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Unable to claim reward');
    } finally {
      setBusyAction(null);
    }
  };

  const sortedEntries = [...entries].sort((a, b) => b[sortBy] - a[sortBy]);

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      onRequireAuth?.('Sign in to generate live friend duel codes.');
      return;
    }
    setError(null);
    const op = openings.find((o) => o.id === selectedOpId) || openings[0];
    if (!op) return;
    try {
      const res = await academyApi.createChallenge({
        openingId: op.id,
        openingName: op.name,
        mode,
        targetScore,
      });
      setChallenges((prev) => [res.challenge, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create challenge');
    }
  };

  const downloadShareCard = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 504;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 960, 504);
    grad.addColorStop(0, '#101827');
    grad.addColorStop(1, '#202D42');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 960, 504);

    ctx.strokeStyle = '#E5B85C';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, 912, 456);

    const rank = getRankForXp(user.xp).current;
    ctx.fillStyle = '#E5B85C';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('GAMBIT ACADEMY · ACHIEVEMENT CARD', 64, 96);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText(user.name, 64, 178);

    ctx.fillStyle = '#AAB7C9';
    ctx.font = '600 28px system-ui, sans-serif';
    ctx.fillText(`Level ${rank.level} · ${rank.title}`, 64, 232);

    const stats = [
      { label: 'TOTAL XP', value: user.xp.toLocaleString() },
      { label: 'DAILY STREAK', value: `${user.streakDays} days` },
      { label: 'OPENINGS STUDIED', value: `${Object.keys(user.mastery).length}` },
    ];
    stats.forEach((s, idx) => {
      const x = 64 + idx * 280;
      ctx.fillStyle = '#182235';
      ctx.fillRect(x, 290, 248, 130);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, 290, 248, 130);
      ctx.fillStyle = '#AAB7C9';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(s.label, x + 22, 332);
      ctx.fillStyle = '#E5B85C';
      ctx.font = 'bold 38px monospace';
      ctx.fillText(s.value, x + 22, 386);
    });

    const link = document.createElement('a');
    link.download = `gambit-academy-${user.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const filteredTournaments = tournaments.filter((t) =>
    statusFilter === 'all' ? true : t.status === statusFilter
  );

  return (
    <div className="space-y-6">
      {/* ── Live Competitive Round Modal ── */}
      {activeRun && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/85 p-3 backdrop-blur-md sm:p-6">
          <div className="w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
            {/* Round Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <Trophy className="h-5 w-5 text-amber-400" />
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-amber-400 uppercase">
                    {activeRun.division} Division · Attempt {activeRun.attemptNumber}/{activeRun.maxAttempts}
                  </p>
                  <p className="text-sm font-black text-white">
                    {roundSummary
                      ? 'Round Complete!'
                      : `Challenge ${qIdx + 1} of ${activeRun.challenges.length}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 font-mono text-xs font-bold tabular-nums">
                <span className="flex items-center gap-1.5 text-sky-300">
                  <Timer className="h-4 w-4" />
                  {elapsedSec}s
                </span>
                <span className="flex items-center gap-1.5 text-amber-400">
                  <Zap className="h-4 w-4" />
                  {roundSummary ? roundSummary.score : liveScore} pts
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveRun(null);
                    setRoundSummary(null);
                  }}
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Exit
                </button>
              </div>
            </div>

            {roundSummary ? (
              <div className="p-6 text-center sm:p-10">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-400/15 text-amber-400">
                  <Trophy className="h-9 w-9" />
                </div>
                <h3 className="mt-4 text-2xl font-black text-white">Tournament Round Recorded!</h3>
                <p className="mt-1 text-xs text-slate-400">
                  {roundSummary.flagged
                    ? 'Your solve speed triggered automated fair-play review.'
                    : 'Your score has been verified and applied to your division standings.'}
                </p>

                <div className="mx-auto mt-6 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Total Score</p>
                    <p className="mt-1 font-mono text-xl font-black text-amber-400 tabular-nums">
                      {roundSummary.score}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Solved</p>
                    <p className="mt-1 font-mono text-xl font-black text-emerald-400 tabular-nums">
                      {roundSummary.correctCount}/{roundSummary.totalCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Speed Bonus</p>
                    <p className="mt-1 font-mono text-xl font-black text-sky-400 tabular-nums">
                      +{roundSummary.speedBonus}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Div. Rank</p>
                    <p className="mt-1 font-mono text-xl font-black text-pink-400 tabular-nums">
                      #{roundSummary.divisionRank || '—'}
                    </p>
                  </div>
                </div>

                {(roundSummary.xpAwarded > 0 || roundSummary.pointsAwarded > 0) && (
                  <p className="mt-5 text-xs font-bold text-emerald-300">
                    Participation Bonus Credited: +{roundSummary.xpAwarded} XP · +{roundSummary.pointsAwarded} Points
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveRun(null);
                    setRoundSummary(null);
                  }}
                  className="mt-6 rounded-xl bg-[#E5B85C] px-6 py-2.5 text-xs font-black text-[#101827] hover:bg-[#f0c975]"
                >
                  View Updated Leaderboard
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
                {/* Interactive Chess Board */}
                <div className="flex flex-col items-center lg:col-span-7">
                  <div className="aspect-square w-full max-w-[420px] overflow-hidden rounded-2xl shadow-2xl">
                    <ChessBoard
                      fen={boardFen}
                      orientation={activeRun.challenges[qIdx]?.playerColor || 'w'}
                      interactive={!questionStatus?.completed}
                      lastMove={lastMove}
                      onMove={handleTournamentMove}
                      preferences={user.preferences}
                    />
                  </div>
                </div>

                {/* Challenge Controls */}
                <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
                  <div>
                    <div className="text-xs font-bold tracking-wider text-pink-400 uppercase">
                      {activeRun.challenges[qIdx]?.title}
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-white">
                      {activeRun.challenges[qIdx]?.prompt}
                    </p>

                    <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                      <span>Turn: {activeRun.challenges[qIdx]?.playerColor === 'w' ? 'White to move' : 'Black to move'}</span>
                      <span>·</span>
                      <span>Strict mode: 1 attempt per board</span>
                    </div>

                    {!questionStatus?.completed && (
                      <button
                        type="button"
                        onClick={() => {
                          setHintsUsedThisQ((h) => h + 1);
                          setHintText(activeRun.challenges[qIdx]?.hint || 'Inspect checks, captures, and undefended pieces.');
                        }}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-slate-700"
                      >
                        <HelpCircle className="h-4 w-4" />
                        Reveal Hint (foregoes No-Hint Bonus)
                      </button>
                    )}

                    {hintText && (
                      <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                        {hintText}
                      </div>
                    )}

                    {questionStatus?.completed && (
                      <div
                        className={`mt-4 rounded-2xl border p-4 text-xs ${
                          questionStatus.correct
                            ? 'border-emerald-600/60 bg-emerald-950/50 text-emerald-100'
                            : 'border-rose-600/60 bg-rose-950/50 text-rose-100'
                        }`}
                      >
                        <p className="text-sm font-black">
                          {questionStatus.correct ? 'Solved!' : 'Missed Challenge'}
                        </p>
                        <p className="mt-1 leading-relaxed">{questionStatus.explanation}</p>
                        {questionStatus.solutionMoves && (
                          <p className="mt-2 font-mono text-[11px] opacity-90">
                            Line: {questionStatus.solutionMoves.join(' ')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    {questionStatus?.completed && (
                      <button
                        type="button"
                        disabled={busyAction === 'finish'}
                        onClick={() => void handleAdvanceOrFinish()}
                        className="w-full rounded-xl bg-gradient-to-r from-[#E5B85C] to-amber-500 py-3 text-xs font-black text-[#101827] shadow-lg transition hover:brightness-105"
                      >
                        {qIdx + 1 < activeRun.challenges.length
                          ? 'Next Challenge →'
                          : 'Finish & Submit Official Score'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Top Header + Share Card ── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Compete, Tournaments &amp; Divisions
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            Compete in weekly skill-verified chess tournaments, climb global standings, and challenge friends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userDivision && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
              <Shield className="h-4 w-4 text-[#E5B85C]" />
              <span className="text-slate-500 dark:text-[#AAB7C9]">Your Division:</span>
              <span className="font-extrabold text-slate-900 dark:text-white">{userDivision.division}</span>
            </div>
          )}
          <button
            type="button"
            onClick={downloadShareCard}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#f0c975]"
          >
            <Download className="h-3.5 w-3.5" /> Share Progress Card
          </button>
        </div>
      </div>

      {/* ── Segmented Sub-Navigation ── */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-slate-800 dark:bg-[#182235]">
        {(
          [
            { id: 'tournaments', label: 'Weekly Tournaments', icon: Trophy },
            { id: 'standings', label: 'Global Standings', icon: Award },
            { id: 'duels', label: 'Friend Duels', icon: Swords },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMainTab(id)}
            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap transition sm:flex-initial ${
              mainTab === id
                ? isCartoon
                  ? 'bg-gradient-to-r from-pink-500 to-violet-600 text-white shadow-sm'
                  : 'bg-[#E5B85C] text-[#101827] shadow-sm'
                : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: WEEKLY CHESS TOURNAMENTS                                        */}
      {/* ════════════════════════════════════════════════════════════════════════ */}
      {mainTab === 'tournaments' && (
        selectedId && detail ? (
          <div className="space-y-6">
            {/* Back & Event Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
                Back to All Tournaments
              </button>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                <span>{formatTypeLabel(detail.tournament.type)}</span>
                <span>·</span>
                <span className="capitalize font-bold text-emerald-600 dark:text-emerald-400">
                  {detail.tournament.status}
                </span>
              </div>
            </div>

            {/* Event Banner + Rules + Prize Card */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div
                className={`space-y-5 p-5 lg:col-span-5 ${
                  isCartoon
                    ? 'rounded-3xl border-2 border-violet-200 bg-white shadow-sm dark:border-violet-500/30 dark:bg-[#1E1B42]'
                    : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
                }`}
              >
                <div>
                  <span className="text-[11px] font-bold tracking-wider text-pink-600 uppercase dark:text-pink-400">
                    {formatTypeLabel(detail.tournament.type)} · {detail.tournament.difficulty} Difficulty
                  </span>
                  <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                    {detail.tournament.title}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                    {detail.tournament.rulesText}
                  </p>
                </div>

                {/* Dates & Scoring Meta */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#182235]">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Window</p>
                    <p className="mt-0.5 font-semibold text-slate-800 dark:text-white">
                      {new Date(detail.tournament.startsAt).toLocaleDateString()} –{' '}
                      {new Date(detail.tournament.endsAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#182235]">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Format</p>
                    <p className="mt-0.5 font-semibold text-slate-800 dark:text-white">
                      {detail.tournament.questionsPerRun} Boards · {detail.tournament.maxAttempts} Tries
                    </p>
                  </div>
                </div>

                {/* Prizes Breakdown */}
                <div className="rounded-2xl border border-amber-400/30 bg-amber-50/40 p-4 text-xs dark:bg-amber-950/20">
                  <p className="font-bold text-amber-700 uppercase dark:text-amber-300">Division Prizes</p>
                  <div className="mt-2 space-y-1.5 text-slate-700 dark:text-slate-200">
                    <div className="flex justify-between">
                      <span>1st Place</span>
                      <span className="font-bold tabular-nums">
                        +{detail.tournament.xpRewardTop1} XP · +{detail.tournament.pointsRewardTop1} Pts
                        {detail.tournament.rewardTitleName ? ` · "${detail.tournament.rewardTitleName}"` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Top 3 Finish</span>
                      <span className="font-bold tabular-nums">
                        +{detail.tournament.xpRewardTop3} XP · +{detail.tournament.pointsRewardTop3} Pts
                        {detail.tournament.rewardItemName ? ` · ${detail.tournament.rewardItemName}` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>First Round Completed</span>
                      <span className="font-semibold tabular-nums">
                        +{detail.tournament.xpRewardParticipation} XP · +{detail.tournament.pointsRewardParticipation} Pts
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Box: Register / Start Round / Claim Reward */}
                <div className="space-y-3 pt-1">
                  {!detail.userRegistration ? (
                    <button
                      type="button"
                      disabled={busyAction === 'register' || detail.tournament.status !== 'active'}
                      onClick={() => void handleRegister(detail.tournament.id)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E5B85C] to-amber-500 px-4 py-2.5 text-xs font-black text-[#101827] shadow-sm transition hover:brightness-105 disabled:opacity-50"
                    >
                      <Flag className="h-4 w-4" />
                      {detail.tournament.status === 'active'
                        ? `Register Now (${userDivision?.division || 'Verified'} Division)`
                        : `Starts ${new Date(detail.tournament.startsAt).toLocaleDateString()}`}
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-50/40 px-3.5 py-2.5 text-xs dark:bg-emerald-950/20">
                        <div>
                          <p className="font-bold text-emerald-700 dark:text-emerald-300">
                            Registered · {detail.userRegistration.division} Division
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                            Best Score: {detail.userRegistration.bestScore} · Rank #
                            {detail.userRegistration.currentRank || '—'} · Attempts:{' '}
                            {detail.userRegistration.attemptsCount}/{detail.tournament.maxAttempts}
                          </p>
                        </div>
                      </div>

                      {detail.tournament.status === 'active' &&
                        detail.userRegistration.attemptsCount < detail.tournament.maxAttempts &&
                        !detail.userRegistration.isDisqualified && (
                          <button
                            type="button"
                            disabled={busyAction === 'start'}
                            onClick={() => void handleStartRound(detail.tournament.id)}
                            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 py-2.5 text-xs font-black text-white shadow-md transition hover:brightness-105 disabled:opacity-50"
                          >
                            <Play className="h-4 w-4 fill-white" />
                            <span>
                              Start Scored Round (Attempt {detail.userRegistration.attemptsCount + 1}/
                              {detail.tournament.maxAttempts})
                            </span>
                          </button>
                        )}

                      {detail.tournament.status === 'ended' &&
                        detail.userRegistration.attemptsCount > 0 &&
                        !detail.userRegistration.rewardClaimed &&
                        !detail.userRegistration.isDisqualified && (
                          <button
                            type="button"
                            disabled={busyAction === 'claim'}
                            onClick={() => void handleClaimReward(detail.tournament.id)}
                            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-white shadow-md hover:bg-emerald-400"
                          >
                            <Award className="h-4 w-4" />
                            <span>Claim Tournament Placement Prize</span>
                          </button>
                        )}

                      {detail.userRegistration.rewardClaimed && (
                        <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-bold text-emerald-600 dark:bg-slate-800 dark:text-emerald-400">
                          <Check className="h-4 w-4" /> Placement Prize Claimed
                        </div>
                      )}
                    </div>
                  )}

                  {/* User Run History */}
                  {detail.userRuns.length > 0 && (
                    <div className="pt-2">
                      <p className="text-[11px] font-bold text-slate-400 uppercase">Your Attempts</p>
                      <div className="mt-1.5 space-y-1.5">
                        {detail.userRuns.map((r, i) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] dark:bg-[#182235]"
                          >
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              Run #{detail.userRuns.length - i}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {r.score} pts · {r.correctCount}/{r.totalCount} · {formatDurationMs(r.elapsedMs)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Division Leaderboard */}
              <div
                className={`p-5 lg:col-span-7 ${
                  isCartoon
                    ? 'rounded-3xl border-2 border-violet-200 bg-white shadow-sm dark:border-violet-500/30 dark:bg-[#1E1B42]'
                    : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#E5B85C]" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">Division Standings</h3>
                  </div>

                  <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#182235]">
                    {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setLbDivision(d)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          lbDivision === d
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#202D42] dark:text-[#E5B85C]'
                            : 'text-slate-500 hover:text-slate-900 dark:text-[#AAB7C9]'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                {detail.leaderboard.length === 0 ? (
                  <div className="py-14 text-center text-xs text-slate-500 dark:text-[#AAB7C9]">
                    No scored entries in {lbDivision === 'All' ? 'this tournament' : `${lbDivision} Division`} yet. Register and set the pace!
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[460px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700/60 dark:text-[#AAB7C9]">
                          <th className="py-2 pr-2">#</th>
                          <th className="py-2">Competitor</th>
                          <th className="py-2">Division</th>
                          <th className="py-2 text-right">Best Score</th>
                          <th className="py-2 text-right">Accuracy</th>
                          <th className="py-2 text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.leaderboard.map((row) => (
                          <tr
                            key={row.registrationId}
                            className={`border-b border-slate-100 dark:border-slate-700/40 ${
                              row.userId === user.id ? 'bg-[#E5B85C]/10 font-semibold' : ''
                            }`}
                          >
                            <td className="py-2.5 pr-2 font-mono font-bold tabular-nums text-slate-600 dark:text-[#E5B85C]">
                              {row.rank}
                            </td>
                            <td className="py-2.5">
                              <div className="flex items-center gap-2.5">
                                <AvatarDisplay avatarId={row.avatarId} frameId={row.frameId} size="sm" />
                                <div className="min-w-0">
                                  <p className="truncate font-bold text-slate-900 dark:text-white">{row.name}</p>
                                  <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                                    {row.titleName}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 text-slate-600 dark:text-[#AAB7C9]">{row.division}</td>
                            <td className="py-2.5 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {row.bestScore}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                              {row.bestAccuracy}%
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                              {formatDurationMs(row.bestTimeMs)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Status Filter Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-[#182235]">
                {(
                  [
                    { id: 'active', label: 'Active Now' },
                    { id: 'scheduled', label: 'Upcoming' },
                    { id: 'ended', label: 'Completed' },
                    { id: 'all', label: 'All Events' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      statusFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#202D42] dark:text-[#E5B85C]'
                        : 'text-slate-500 hover:text-slate-900 dark:text-[#AAB7C9]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                Divisions match players by verified skill rating, XP, and mastery.
              </p>
            </div>

            {loadingTours ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#182235]" />
                ))}
              </div>
            ) : filteredTournaments.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]">
                No tournaments match the selected filter right now. Check Active Now or Upcoming!
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredTournaments.map((t) => (
                  <div
                    key={t.id}
                    className={`flex flex-col justify-between p-5 transition hover:-translate-y-0.5 ${
                      isCartoon
                        ? 'rounded-3xl border-2 border-violet-200/80 bg-white shadow-sm hover:border-pink-400 dark:border-violet-500/30 dark:bg-[#1E1B42]'
                        : 'rounded-2xl border border-slate-200 bg-white hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold tracking-wider text-pink-600 uppercase dark:text-pink-400">
                          {formatTypeLabel(t.type)}
                        </span>
                        <span className="font-semibold text-slate-500 dark:text-[#AAB7C9]">
                          {t.difficulty} · {t.questionsPerRun} Boards
                        </span>
                      </div>

                      <h3 className="mt-2 text-base font-black text-slate-900 dark:text-white">
                        {t.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                        {t.description}
                      </p>

                      {/* Meta Info */}
                      <div className="mt-3 space-y-1 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" /> {t.participantCount} Entered
                          </span>
                          <span className="flex items-center gap-1 font-semibold text-amber-600 dark:text-[#E5B85C]">
                            <Coins className="h-3.5 w-3.5" /> Top Prize +{t.pointsRewardTop1} Pts
                          </span>
                        </div>
                        {(t.rewardItemName || t.rewardTitleName) && (
                          <div className="flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-300">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Unlock: {t.rewardItemName || t.rewardTitleName}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-700/60">
                      {t.userRegistration ? (
                        <div className="mb-2.5 flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          <span>{t.userRegistration.division} Division</span>
                          <span>
                            Best: {t.userRegistration.bestScore} (#{t.userRegistration.currentRank || '—'})
                          </span>
                        </div>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(t.id);
                          setLbDivision(t.userRegistration?.division || 'All');
                        }}
                        className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-[#E5B85C] dark:text-[#101827] dark:hover:bg-[#f0c975]"
                      >
                        {t.status === 'active'
                          ? t.userRegistration
                            ? 'Open Arena & Standings'
                            : 'View Rules & Enter'
                          : 'View Tournament'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* ════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: GLOBAL STANDINGS                                                */}
      {/* ════════════════════════════════════════════════════════════════════════ */}
      {mainTab === 'standings' && (
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">Global Standings</h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'xp', label: 'XP' },
                  { id: 'weeklyPoints', label: 'Weekly' },
                  { id: 'openingsMastered', label: 'Mastered' },
                  { id: 'streakDays', label: 'Streak' },
                  { id: 'puzzleAccuracy', label: 'Accuracy' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold sm:min-h-0 ${
                    sortBy === s.id
                      ? 'bg-[#E5B85C] text-[#101827]'
                      : 'bg-slate-100 text-slate-600 dark:bg-[#182235] dark:text-[#AAB7C9]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700/60 dark:text-[#AAB7C9]">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2">Player</th>
                  <th className="py-2 text-right">XP</th>
                  <th className="py-2 text-right">Weekly</th>
                  <th className="py-2 text-right">Streak</th>
                  <th className="py-2 text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody>
                {sortedEntries.map((entry, idx) => (
                  <tr
                    key={entry.id}
                    className={`border-b border-slate-100 dark:border-slate-700/40 ${
                      entry.id === user.id ? 'bg-[#E5B85C]/10 font-semibold' : ''
                    }`}
                  >
                    <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                    <td className="py-2.5">
                      <p className="text-slate-900 dark:text-[#F8FAFC]">{entry.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{entry.rank}</p>
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                      {entry.xp.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#E5B85C]">
                      {entry.weeklyPoints}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-[#AAB7C9]">
                      {entry.streakDays}d
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#22C55E]">
                      {entry.puzzleAccuracy}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!user.publicProfile && (
            <p className="mt-3 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
              Your profile is currently hidden from public leaderboards. Toggle visibility in Settings.
            </p>
          )}
        </section>
      )}

      {/* ════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: FRIEND DUELS                                                    */}
      {/* ════════════════════════════════════════════════════════════════════════ */}
      {mainTab === 'duels' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Create Friend Challenge
              </h2>
            </div>
            <form onSubmit={handleCreateChallenge} className="mt-3 space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                  Opening
                </label>
                <select
                  value={selectedOpId}
                  onChange={(e) => setSelectedOpId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                >
                  {openings.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                    Mode
                  </label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as FriendChallenge['mode'])}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  >
                    <option value="accuracy_duel">Accuracy Duel</option>
                    <option value="memory_sequence">Memory Sequence</option>
                    <option value="speed_run">Speed Run</option>
                    <option value="identify_opening">Identify Opening</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                    Target Score (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={targetScore}
                    onChange={(e) => setTargetScore(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  />
                </div>
              </div>
              {error && <p className="text-xs text-[#EF4444]">{error}</p>}
              <button
                type="submit"
                className="w-full rounded-xl bg-[#E5B85C] py-2.5 text-xs font-semibold text-[#101827]"
              >
                Generate Challenge Code
              </button>
            </form>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#22C55E]" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">Active Duel Codes</h2>
              </div>
              <div className="mt-3 space-y-2">
                {challenges.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700/60 dark:bg-[#182235]"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{ch.openingName}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                        by {ch.creatorName} · Target {ch.targetScore}%
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(ch.code).catch(() => {});
                        setCopiedCode(ch.code);
                        setTimeout(() => setCopiedCode(null), 1500);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-slate-800 dark:border-slate-600 dark:bg-[#202D42] dark:text-[#E5B85C]"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedCode === ch.code ? 'Copied' : ch.code}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
