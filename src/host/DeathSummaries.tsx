import type { DayDeathView, Language, ModeratorView, VoteOutView } from '../../shared/views';
import { fullName } from '../../shared/accounts';
import { deathLine } from '../components/DeathReveal';
import { PlayerName } from '../components/PlayerName';
import { pick } from '../i18n';
import { roleArt } from '../components/RoleCard';
import { MoonMark } from '../components/ui';

/** Reminds the moderator who left today, and as what, while they announce it. */
export function DeathSummaries({ view, lang }: { view: ModeratorView; lang: Language }) {
  const deaths: Array<VoteOutView | DayDeathView> = [...view.dayDeaths, ...(view.voteOut ? [view.voteOut] : [])];
  return deaths.sort((a, b) => a.at - b.at).map((death) => <DeathSummary key={death.id} death={death} lang={lang} />);
}

function DeathSummary({ death, lang }: { death: VoteOutView | DayDeathView; lang: Language }) {
  const { player, alsoDied } = death;
  const art = roleArt(player.roleKey, 'small');
  const details = [
    deathLine(death, lang, 'alone'),
    'die' in death &&
      pick(lang, `${death.die} to banish, ${death.live} to keep`, `${death.die} เสียงให้ออก ${death.live} เสียงให้อยู่`),
    alsoDied.length > 0 &&
      `${pick(lang, 'Also died', 'เสียชีวิตด้วย')}: ${alsoDied
        .map((entry) => `${fullName(entry)} · ${lang === 'th' ? entry.roleNameTh : entry.roleNameEn}`)
        .join(', ')}`
  ];
  return (
    <section className="panel vote-out-summary" aria-label={pick(lang, 'Died today', 'เสียชีวิตวันนี้')}>
      <div className="result-my-art">{art ? <img src={art} alt="" /> : <MoonMark size={26} />}</div>
      <div className="result-my-copy">
        <strong>
          <PlayerName {...player} /> · {lang === 'th' ? player.roleNameTh : player.roleNameEn}
        </strong>
        <span className="small muted">{details.filter(Boolean).join(' · ')}</span>
      </div>
    </section>
  );
}
