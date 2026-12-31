import type { Language, ModeratorView } from '../api';
import { phaseWord, pick } from '../i18n';
import { Icon, type IconName } from '../components/ui';

const ROUND_PHASES: ReadonlyArray<{ phase: ModeratorView['phase']; icon: IconName }> = [
  { phase: 'NIGHT', icon: 'moon' },
  { phase: 'DAWN_REVIEW', icon: 'clock' },
  { phase: 'DAY', icon: 'sun' },
  { phase: 'VOTING', icon: 'vote' }
];

/** Where the table is in the round. Hidden outside a round, when it says nothing. */
export function PhaseTrack({ phase, round, lang }: { phase: ModeratorView['phase']; round: number; lang: Language }) {
  const current = ROUND_PHASES.findIndex((step) => step.phase === phase);
  if (current < 0) return null;
  return (
    <div className="phase-track">
      <span className="phase-track-round">{pick(lang, `Round ${round}`, `รอบที่ ${round}`)}</span>
      <ol aria-label={pick(lang, 'Phases in this round', 'ช่วงในรอบนี้')}>
        {ROUND_PHASES.map((step, index) => (
          <li
            key={step.phase}
            aria-current={index === current ? 'step' : undefined}
            data-done={index < current || undefined}
          >
            <Icon name={step.icon} size={14} />
            <span>{phaseWord(step.phase, lang)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
