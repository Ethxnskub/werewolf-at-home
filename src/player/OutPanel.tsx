import type { Language, PlayerView } from '../api';
import { pick } from '../i18n';
import { nameFinder, ownRoleName } from '../players';

function outNote(view: PlayerView, lang: Language): string {
  if (view.players.some((player) => player.alive && player.roleKey)) {
    return pick(
      lang,
      'You can now see everyone’s role below. Keep it secret until the game ends.',
      'ตอนนี้คุณเห็นบทบาทของทุกคนด้านล่างแล้ว เก็บเป็นความลับจนกว่าเกมจะจบ'
    );
  }
  if (view.pendingHunterShot?.canShoot) {
    return pick(lang, 'You see everyone’s role after your shot.', 'คุณจะเห็นบทบาทของทุกคนหลังจากยิงแล้ว');
  }
  return pick(
    lang,
    'You still write to the living, so their roles stay hidden from you until the game ends.',
    'คุณยังเขียนจดหมายถึงผู้ที่มีชีวิตอยู่ บทบาทของพวกเขาจึงถูกซ่อนจากคุณจนจบเกม'
  );
}

/** For players who are out: who they were, and what they may see from now on. */
export function OutPanel({ view, lang }: { view: PlayerView; lang: Language }) {
  const lastVote = view.day?.lastVoteResult;
  return (
    <section className="pl-card out-card" aria-label={pick(lang, 'You are out: village updates', 'คุณออกจากเกมแล้ว: ความเคลื่อนไหวหมู่บ้าน')}>
      <p className="eyebrow">{pick(lang, 'Watching the village', 'กำลังดูหมู่บ้าน')}</p>
      <div className="out-card-head">
        <div>
          <h2 className="pl-title">{pick(lang, 'You are out', 'คุณออกจากเกมแล้ว')}</h2>
        </div>
        <span className="pill pill-muted">
          {view.players.filter((player) => player.alive).length} {pick(lang, 'alive', 'คนที่มีชีวิต')}
        </span>
      </div>
      <p className="out-role-line">
        {pick(lang, 'Your role was', 'บทบาทของคุณคือ')} <strong>{ownRoleName(view.you, lang)}</strong>
      </p>
      <p className="muted small">{outNote(view, lang)}</p>
      {lastVote && (
        <div className="out-section">
          <h3>{pick(lang, 'Latest vote', 'ผลโหวตล่าสุด')}</h3>
          <div className="out-vote-row">
            <strong>
              {nameFinder(view.players)(lastVote.nomineeId)}
            </strong>
            <span className={`pill ${lastVote.eliminated ? 'out-vote-eliminated' : 'out-vote-kept'}`}>
              {lastVote.eliminated ? pick(lang, 'Voted out', 'ถูกโหวตออก') : pick(lang, 'Stayed', 'อยู่ต่อ')}
            </span>
          </div>
          <p className="muted small">
            {pick(lang, 'Live', 'อยู่')} {lastVote.live} · {pick(lang, 'Die', 'ออก')} {lastVote.die} ·{' '}
            {pick(lang, 'votes', 'โหวต')} {lastVote.totalVotes}
          </p>
        </div>
      )}
    </section>
  );
}
