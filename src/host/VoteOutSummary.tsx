import type { Language, VoteOutView } from '../../shared/views';
import { pick } from '../i18n';
import { roleArt } from '../components/RoleCard';
import { MoonMark } from '../components/ui';

/** Reminds the moderator who just left, and as what, while they announce it. */
export function VoteOutSummary({ voteOut, lang }: { voteOut: VoteOutView; lang: Language }) {
  const { player } = voteOut;
  const art = roleArt(player.roleKey, 'small');
  return (
    <section className="panel vote-out-summary" aria-label={pick(lang, 'Voted out', 'ถูกโหวตออก')}>
      <div className="result-my-art">{art ? <img src={art} alt="" /> : <MoonMark size={26} />}</div>
      <div className="result-my-copy">
        <span className="section-label">
          {pick(lang, `Day ${voteOut.round} vote`, `ผลโหวตวันที่ ${voteOut.round}`)}
        </span>
        <strong>
          {player.name} · {lang === 'th' ? player.roleNameTh : player.roleNameEn}
        </strong>
        <span className="small muted">
          {voteOut.savedName
            ? pick(lang, `Died in place of ${voteOut.savedName}`, `ตายแทน ${voteOut.savedName}`)
            : pick(lang, 'Voted out', 'ถูกโหวตออก')}
          {' · '}
          {pick(
            lang,
            `${voteOut.die} to banish, ${voteOut.live} to keep`,
            `${voteOut.die} เสียงให้ออก ${voteOut.live} เสียงให้อยู่`
          )}
          {voteOut.alsoDied.length > 0 &&
            ` · ${pick(lang, 'Also died', 'เสียชีวิตด้วย')}: ${voteOut.alsoDied.map((entry) => entry.name).join(', ')}`}
        </span>
      </div>
    </section>
  );
}
