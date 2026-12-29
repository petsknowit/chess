import React, { useState } from 'react';
import { Compass, X, Check } from 'lucide-react';
import type { PlayingStyleProfile } from '../../chess/types.ts';

interface PlayingStyleAssessmentProps {
  initialProfile?: PlayingStyleProfile | null;
  onSave: (profile: PlayingStyleProfile) => void;
  onClose?: () => void;
  isModal?: boolean;
}

const EXPERIENCE_OPTIONS: { id: PlayingStyleProfile['experience']; label: string; desc: string }[] = [
  { id: 'beginner', label: 'Complete Beginner', desc: 'Just learning opening rules and piece safety.' },
  { id: 'casual', label: 'Casual Player', desc: 'Know the basics and want simple reliable lines.' },
  { id: 'intermediate', label: 'Club Intermediate', desc: 'Comfortable with pawn plans and basic tactics.' },
  { id: 'advanced', label: 'Advanced Competitor', desc: 'Ready for sharp imbalances and deeper theory.' },
];

const STYLE_OPTIONS: { id: PlayingStyleProfile['style']; label: string; desc: string }[] = [
  { id: 'attacking', label: 'Attacking & Direct', desc: 'Fast initiative, f7 threats, and open files.' },
  { id: 'positional', label: 'Positional & Calm', desc: 'Long-term space, harmony, and squeezing weaknesses.' },
  { id: 'balanced', label: 'Balanced & Flexible', desc: 'Adapt cleanly between tactics and strategy.' },
  { id: 'counterattacking', label: 'Counterattacking', desc: 'Absorb pressure, then dismantle overextended centers.' },
];

const TEMPO_OPTIONS: { id: PlayingStyleProfile['tempo']; label: string; desc: string }[] = [
  { id: 'tactical', label: 'Sharp & Tactical', desc: 'Concrete forks, pins, traps, and calculations.' },
  { id: 'patient', label: 'Patient & Methodical', desc: 'Quiet improvements and safe castling first.' },
  { id: 'flexible', label: 'Depends on Position', desc: 'Enjoy switching gears based on my opponent.' },
];

const MEMO_OPTIONS: { id: PlayingStyleProfile['memorizationComfort']; label: string; desc: string }[] = [
  { id: 'low', label: 'Minimal Theory', desc: 'Prefer plans I can learn in 10–15 minutes.' },
  { id: 'medium', label: 'Moderate Prep', desc: 'Happy learning key lines and common traps.' },
  { id: 'high', label: 'Deep Preparation', desc: 'Love memorizing sharp theoretical battles.' },
];

export const PlayingStyleAssessment: React.FC<PlayingStyleAssessmentProps> = ({
  initialProfile,
  onSave,
  onClose,
  isModal = false,
}) => {
  const [experience, setExperience] = useState<PlayingStyleProfile['experience']>(
    initialProfile?.experience ?? 'beginner'
  );
  const [style, setStyle] = useState<PlayingStyleProfile['style']>(
    initialProfile?.style ?? 'balanced'
  );
  const [tempo, setTempo] = useState<PlayingStyleProfile['tempo']>(
    initialProfile?.tempo ?? 'flexible'
  );
  const [memorizationComfort, setMemorizationComfort] = useState<PlayingStyleProfile['memorizationComfort']>(
    initialProfile?.memorizationComfort ?? 'low'
  );

  const handleSubmit = () => {
    onSave({
      experience,
      style,
      tempo,
      memorizationComfort,
      updatedAt: new Date().toISOString(),
    });
    onClose?.();
  };

  const content = (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        <div className="flex items-center gap-2.5">
          <Compass className="w-5 h-5 text-amber-500 shrink-0" />
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
              Your Playing Style Profile
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Four quick answers personalize opening recommendations across the library.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close style assessment"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
        <section>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            1. Current Experience
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {EXPERIENCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setExperience(opt.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  experience === opt.id
                    ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-500/10'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </section>

        <section>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            2. Favorite Chess Style
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStyle(opt.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  style === opt.id
                    ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-500/10'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </section>

        <section>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            3. Preferred Game Tempo
          </p>
          <div className="grid sm:grid-cols-3 gap-2">
            {TEMPO_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTempo(opt.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  tempo === opt.id
                    ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-500/10'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </section>

        <section>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            4. Memorization Comfort
          </p>
          <div className="grid sm:grid-cols-3 gap-2">
            {MEMO_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMemorizationComfort(opt.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  memorizationComfort === opt.id
                    ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-500/10'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={handleSubmit}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
        >
          <Check className="w-4 h-4" />
          Save Style Profile
        </button>
      </div>
    </div>
  );

  if (!isModal) return content;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl">{content}</div>
    </div>
  );
};
