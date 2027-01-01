import type { Language, PackMemberView, PlayerNightPromptView, PlayerView } from '../../api';
import { Seat } from '../../components/Avatar';
import { Icon } from '../../components/ui';
import { pick } from '../../i18n';

/** The same for two who want the same, in whatever order they tapped. */
const wishOf = ({ targets }: PackMemberView) => targets.map(({ id }) => id).sort().join();

/** What most of the others want. In a tie the one that was there first. */
function leadingWish(others: PackMemberView[]): PackMemberView | undefined {
  const chosen = others.filter(({ choice }) => choice !== null);
  const votes = (member: PackMemberView) => chosen.filter((other) => wishOf(other) === wishOf(member)).length;
  return chosen.reduce<PackMemberView | undefined>((best, member) => (!best || votes(member) > votes(best) ? member : best), undefined);
}

const namesOf = (people: Array<{ name: string }>) => people.map(({ name }) => name).join(', ');

function headline(pack: PackMemberView[], agreed: boolean, youId: string, lang: Language): string {
  const chosen = pack.filter(({ choice }) => choice !== null);
  const [first] = chosen;
  if (!first) return pick(lang, 'Nobody has chosen yet. You see each other’s choices here.', 'ยังไม่มีใครเลือก ตัวเลือกของทุกคนจะแสดงที่นี่');
  const victims = namesOf(first.targets);
  if (agreed) {
    return victims
      ? pick(lang, `The pack agrees: ${victims}.`, `ฝูงเห็นตรงกัน: ${victims}`)
      : pick(lang, 'The pack agrees to spare everyone tonight.', 'ฝูงเห็นตรงกันว่าคืนนี้จะไม่โจมตีใคร');
  }
  if (new Set(chosen.map(wishOf)).size > 1) {
    return pick(
      lang,
      'You do not agree yet. Most votes count, and in a tie whoever chose first decides.',
      'ยังเห็นไม่ตรงกัน ระบบจะใช้เสียงส่วนใหญ่ ถ้าเสมอกันจะใช้ของคนที่เลือกก่อน'
    );
  }
  const others = pack.filter(({ id, choice }) => id !== youId && choice === null);
  if (pack.some(({ id, choice }) => id === youId && choice !== null)) {
    return pick(lang, `Waiting for ${namesOf(others)}.`, `รอ ${namesOf(others)}`);
  }
  return victims
    ? pick(lang, `${namesOf(chosen)} chose ${victims}. Do you agree?`, `${namesOf(chosen)} เลือก ${victims} คุณเห็นด้วยไหม?`)
    : pick(lang, `${namesOf(chosen)} would spare everyone. Do you agree?`, `${namesOf(chosen)} ไม่อยากโจมตีใคร คุณเห็นด้วยไหม?`);
}

/**
 * The pack at its table: whom each of them wants tonight, as it happens, and one tap to
 * want the same. Everyone in it can change their mind until the moderator goes on.
 */
export function PackCouncil({
  view,
  prompt: { pack, packAgreed: agreed },
  lang,
  sending,
  submit
}: {
  view: PlayerView;
  prompt: PlayerNightPromptView;
  lang: Language;
  sending: boolean;
  submit: (choice: Record<string, unknown>) => void;
}) {
  const { you, players } = view;
  const mine = pack.find(({ id }) => id === you.id);
  const wish = leadingWish(pack.filter(({ id }) => id !== you.id));
  const canJoin = wish && !agreed && (!mine?.choice || wishOf(mine) !== wishOf(wish));
  const seatOf = (id: string) => <Seat player={players.find((player) => player.id === id)} />;
  const targetIds = wish?.targets.map(({ id }) => id) ?? [];
  return (
    <section className="pack-council" data-agreed={agreed || undefined} aria-label={pick(lang, 'The pack', 'ฝูงหมาป่า')}>
      <p className="pack-status" role="status" aria-live="polite">
        <Icon name={agreed ? 'check' : 'users'} size={18} />
        {headline(pack, agreed, you.id, lang)}
      </p>
      <ul className="pack-members">
        {pack.map(({ id, name, choice, targets }) => (
          <li key={id} className="pack-member">
            <span className="pack-person">
              {seatOf(id)}
              <span className="pack-name">{id === you.id ? pick(lang, 'You', 'คุณ') : name}</span>
            </span>
            {choice === null ? (
              <span className="pack-wish muted">
                <span className="pack-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                {pick(lang, 'choosing', 'กำลังเลือก')}
              </span>
            ) : (
              // A new key for a new wish, so that a change is seen.
              <span key={wishOf({ id, name, choice, targets }) || choice} className="pack-wish" data-made="">
                <Icon name="arrow-right" size={14} />
                {targets.length === 0
                  ? pick(lang, 'Nobody tonight', 'ไม่โจมตีใคร')
                  : targets.map((target) => (
                      <span key={target.id} className="pack-target">
                        {seatOf(target.id)}
                        <span className="pack-name">{target.name}</span>
                      </span>
                    ))}
                {choice === 'convert' && <span className="pack-note">{pick(lang, 'turn into a Werewolf', 'เปลี่ยนเป็นหมาป่า')}</span>}
              </span>
            )}
          </li>
        ))}
      </ul>
      {canJoin && (
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={sending}
          onClick={() => submit(targetIds.length > 0 ? { targetIds, targetId: targetIds[0] } : { choice: 'skip' })}
        >
          <Icon name="check" size={18} />
          {targetIds.length > 0
            ? pick(lang, `Agree on ${namesOf(wish.targets)}`, `เห็นด้วย: ${namesOf(wish.targets)}`)
            : pick(lang, 'Agree to spare everyone', 'เห็นด้วยว่าไม่โจมตีใคร')}
        </button>
      )}
    </section>
  );
}
