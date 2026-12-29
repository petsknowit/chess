import type { OpeningMastery } from './types.ts';

export interface AcademyRank {
  level: number;
  title: string;
  minXp: number;
  nextXp: number | null;
}

export const ACADEMY_RANKS: AcademyRank[] = [
  { level: 1, title: 'Chess Rookie', minXp: 0, nextXp: 250 },
  { level: 2, title: 'Pawn Apprentice', minXp: 250, nextXp: 600 },
  { level: 3, title: 'Knight Explorer', minXp: 600, nextXp: 1100 },
  { level: 4, title: 'Bishop Strategist', minXp: 1100, nextXp: 1800 },
  { level: 5, title: 'Rook Commander', minXp: 1800, nextXp: 2700 },
  { level: 6, title: "Queen's Apprentice", minXp: 2700, nextXp: 4000 },
  { level: 7, title: 'Chess Expert', minXp: 4000, nextXp: 6000 },
  { level: 8, title: 'Chess Master', minXp: 6000, nextXp: null },
];

export function getRankForXp(xp: number): {
  current: AcademyRank;
  progressPct: number;
  xpIntoLevel: number;
  xpNeededForNext: number;
} {
  let current = ACADEMY_RANKS[0];
  for (const r of ACADEMY_RANKS) {
    if (xp >= r.minXp) current = r;
  }
  if (current.nextXp === null) {
    return { current, progressPct: 100, xpIntoLevel: xp - current.minXp, xpNeededForNext: 0 };
  }
  const span = current.nextXp - current.minXp;
  const into = Math.max(0, xp - current.minXp);
  return {
    current,
    progressPct: Math.min(100, Math.round((into / span) * 100)),
    xpIntoLevel: into,
    xpNeededForNext: Math.max(0, current.nextXp - xp),
  };
}

/**
 * Weighted Opening Mastery calculation.
 * Never grants 100% from opening a single lesson once.
 */
export function computeMasteryScore(m: Omit<OpeningMastery, 'masteryScore'>, totalVariations: number): number {
  const lessonPart = m.lessonCompleted ? 15 : 0;
  const variationRatio = totalVariations > 0 ? Math.min(1, m.variationsCompleted.length / totalVariations) : 0;
  const variationPart = variationRatio * 20;
  const accuracyPart = Math.min(100, m.moveAccuracy) * 0.15;
  const memoryPart = Math.min(100, m.memoryAccuracy) * 0.20;
  const quizPart = Math.min(100, m.quizScore) * 0.15;
  const practiceRatio = m.practiceGames >= 2 ? Math.min(1, m.practiceWins / Math.max(1, m.practiceGames) * 0.7 + 0.3) : m.practiceGames * 0.25;
  const practicePart = practiceRatio * 10;
  const reviewPart = Math.min(1, m.reviewCount / 3) * 5;
  return Math.min(100, Math.round(lessonPart + variationPart + accuracyPart + memoryPart + quizPart + practicePart + reviewPart));
}

// Lightweight Web Audio API chess move sounds (no external audio assets required)
let audioCtx: AudioContext | null = null;

function ensureAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playChessSound(type: 'move' | 'capture' | 'check' | 'castle' | 'success' | 'error' | 'levelup', enabled = true): void {
  if (!enabled) return;
  const ctx = ensureAudio();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (type === 'move' || type === 'castle') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.065);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.start(now);
    osc.stop(now + 0.09);
  } else if (type === 'capture') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.start(now);
    osc.stop(now + 0.12);
  } else if (type === 'check') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.15);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.19);
  } else if (type === 'success' || type === 'levelup') {
    osc.type = 'sine';
    const notes = type === 'levelup' ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25];
    osc.frequency.setValueAtTime(notes[0], now);
    notes.forEach((f, idx) => {
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
    });
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + notes.length * 0.08 + 0.16);
    osc.start(now);
    osc.stop(now + notes.length * 0.08 + 0.18);
  } else if (type === 'error') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.setValueAtTime(140, now + 0.07);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}

// Compute attacked, defended, threatened, and center control overlays directly from chess.js state
import { Chess, type Square } from 'chess.js';

export const CENTER_SQUARES: Square[] = ['e4', 'd4', 'e5', 'd5'];

export function analyzeBoardOverlays(fen: string): {
  attackedByWhite: Set<Square>;
  attackedByBlack: Set<Square>;
  threatenedSquares: Set<Square>;
  defendedSquares: Set<Square>;
  centerControl: Record<string, { w: number; b: number }>;
} {
  const chess = new Chess(fen);
  const attackedByWhite = new Set<Square>();
  const attackedByBlack = new Set<Square>();
  const defendedSquares = new Set<Square>();
  const threatenedSquares = new Set<Square>();
  const centerControl: Record<string, { w: number; b: number }> = {
    e4: { w: 0, b: 0 },
    d4: { w: 0, b: 0 },
    e5: { w: 0, b: 0 },
    d5: { w: 0, b: 0 },
  };

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];

  for (const f of files) {
    for (const r of ranks) {
      const sq = `${f}${r}` as Square;
      const wAtt = chess.attackers(sq, 'w');
      const bAtt = chess.attackers(sq, 'b');
      if (wAtt.length > 0) attackedByWhite.add(sq);
      if (bAtt.length > 0) attackedByBlack.add(sq);
      if (sq in centerControl) {
        centerControl[sq] = { w: wAtt.length, b: bAtt.length };
      }
      const piece = chess.get(sq);
      if (piece) {
        if (piece.color === 'w') {
          if (wAtt.length > 0) defendedSquares.add(sq);
          if (bAtt.length > wAtt.length || (piece.type !== 'p' && bAtt.length > 0)) {
            if (bAtt.length > 0) threatenedSquares.add(sq);
          }
        } else {
          if (bAtt.length > 0) defendedSquares.add(sq);
          if (wAtt.length > bAtt.length || (piece.type !== 'p' && wAtt.length > 0)) {
            if (wAtt.length > 0) threatenedSquares.add(sq);
          }
        }
      }
    }
  }

  return { attackedByWhite, attackedByBlack, threatenedSquares, defendedSquares, centerControl };
}
