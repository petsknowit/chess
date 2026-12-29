import React, { useMemo } from 'react';
import { CheckCircle2, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface RepertoireAuditPanelProps {
  user: AcademyUser;
  openings: Opening[];
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

interface CoverageBucket {
  id: string;
  label: string;
  side: 'White' | 'Black';
  desc: string;
  match: (op: Opening) => boolean;
}

const COVERAGE_BUCKETS: CoverageBucket[] = [
  {
    id: 'w_e4',
    label: '1. e4 White Weapon',
    side: 'White',
    desc: 'Direct central opening for attacking or classical play.',
    match: (op) => op.side === 'White' && /italian|ruy lopez|scotch|king's gambit|vienna|bishop/i.test(op.name + ' ' + op.category),
  },
  {
    id: 'w_d4',
    label: '1. d4 White Weapon',
    side: 'White',
    desc: 'Positional Queen’s pawn structure for long-term pressure.',
    match: (op) => op.side === 'White' && /queen's gambit|london|catalan|trompowsky|colle|torre/i.test(op.name + ' ' + op.category),
  },
  {
    id: 'w_flank',
    label: 'Flank / System Option',
    side: 'White',
    desc: 'Flexible surprise weapon outside 1.e4 and 1.d4 mainlines.',
    match: (op) => op.side === 'White' && /english|reti|réti|bird|larsen|flank|system/i.test(op.name + ' ' + op.category),
  },
  {
    id: 'b_e4e5',
    label: 'Classical Answer vs 1. e4',
    side: 'Black',
    desc: 'Solid symmetrical reply fighting for e5 immediately.',
    match: (op) => op.side === 'Black' && /petrov|petroff|philidor|berlin|two knights|ruy lopez|italian/i.test(op.name + ' ' + op.eco),
  },
  {
    id: 'b_sicilian',
    label: 'Sharp Answer vs 1. e4',
    side: 'Black',
    desc: 'Asymmetrical counterattacking weapon (Sicilian family).',
    match: (op) => op.side === 'Black' && /sicilian|scandinavian|alekhine/i.test(op.name + ' ' + op.category),
  },
  {
    id: 'b_semi',
    label: 'Solid Semi-Open vs 1. e4',
    side: 'Black',
    desc: 'Low-tactics positional shield (French or Caro-Kann).',
    match: (op) => op.side === 'Black' && /french|caro-kann|pirc|modern/i.test(op.name + ' ' + op.category),
  },
  {
    id: 'b_d4',
    label: 'Defense vs 1. d4',
    side: 'Black',
    desc: 'Dependable setup against Queen’s Gambit and London System.',
    match: (op) => op.side === 'Black' && /queen's gambit declined|slav|king's indian|nimzo|grünfeld|grunfeld|dutch|benoni/i.test(op.name + ' ' + op.category),
  },
];

export const RepertoireAuditPanel: React.FC<RepertoireAuditPanelProps> = ({
  user,
  openings,
  onUpdateUser,
}) => {
  const activeIds = useMemo(() => {
    const set = new Set<string>([...(user.favorites || []), ...(user.repertoireIds || [])]);
    for (const [id, m] of Object.entries(user.mastery || {})) {
      if (m.masteryScore > 0 || m.lessonCompleted) set.add(id);
    }
    return set;
  }, [user.favorites, user.repertoireIds, user.mastery]);

  const activeOpenings = useMemo(
    () => openings.filter((op) => activeIds.has(op.id)),
    [openings, activeIds]
  );

  const report = useMemo(() => {
    return COVERAGE_BUCKETS.map((bucket) => {
      const coveredBy = activeOpenings.filter(bucket.match);
      const suggestions = openings.filter((op) => bucket.match(op) && !activeIds.has(op.id)).slice(0, 2);
      return { bucket, coveredBy, suggestions };
    });
  }, [activeOpenings, openings, activeIds]);

  const coveredCount = report.filter((r) => r.coveredBy.length > 0).length;
  const coveragePct = Math.round((coveredCount / COVERAGE_BUCKETS.length) * 100);

  const addToRepertoire = (openingId: string) => {
    onUpdateUser((prev) => {
      const nextRep = Array.from(new Set([...(prev.repertoireIds || []), openingId]));
      return { ...prev, repertoireIds: nextRep };
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-amber-700 dark:text-[#E5B85C]">
              <ShieldCheck className="h-4 w-4" />
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                Repertoire Gap Checker
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">
              Audits your favorited, saved, and practiced openings ({activeOpenings.length} tracked) against core White and Black families.
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-[#E5B85C]">
              {coveragePct}%
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
              {coveredCount} / {COVERAGE_BUCKETS.length} covered
            </p>
          </div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#101827]">
          <div className="h-full rounded-full bg-[#22C55E] transition-all" style={{ width: `${coveragePct}%` }} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {report.map(({ bucket, coveredBy, suggestions }) => {
          const ok = coveredBy.length > 0;
          return (
            <div
              key={bucket.id}
              className={`rounded-xl border p-4 ${
                ok
                  ? 'border-emerald-500/35 bg-white dark:bg-[#202D42]'
                  : 'border-amber-500/35 bg-white dark:bg-[#202D42]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                    {bucket.side} Repertoire
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{bucket.label}</h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">{bucket.desc}</p>
                </div>
                {ok ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[#22C55E]" />
                ) : (
                  <ShieldAlert className="h-5 w-5 shrink-0 text-[#E5B85C]" />
                )}
              </div>

              {ok ? (
                <p className="mt-3 text-xs text-emerald-700 dark:text-[#22C55E]">
                  Covered by: <strong>{coveredBy.map((o) => o.name).slice(0, 3).join(', ')}</strong>
                </p>
              ) : (
                <div className="mt-3 space-y-1.5">
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-[#E5B85C]">
                    Gap detected — add a weapon:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.length > 0 ? (
                      suggestions.map((op) => (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => addToRepertoire(op.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                        >
                          <Plus className="h-3 w-3 text-[#E5B85C]" /> Add {op.name}
                        </button>
                      ))
                    ) : (
                      <span className="text-xs text-slate-500">Explore the Opening Library to add one.</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
