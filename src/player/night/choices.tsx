import { useState } from 'react';
import type { Language, PlayerNightPromptView, PlayerView } from '../../api';
import { Seat, SeatContent } from '../../components/Avatar';
import { RadioCards, type RadioCardOption } from '../../components/RadioCards';
import { Icon } from '../../components/ui';
import { pick } from '../../i18n';
import { PlayerName } from '../../components/PlayerName';
import { fullNameFinder, roleNameOf } from '../../players';

const LETTER_LENGTH = 120;

/** What every kind of night choice gets to work with. */
export interface ChoiceProps {
  view: PlayerView;
  prompt: PlayerNightPromptView;
  lang: Language;
  sending: boolean;
  submit: (choice: Record<string, unknown>) => void;
}

function targetOptions({ view, prompt, lang }: ChoiceProps): RadioCardOption[] {
  const wantedBy = (id: string) =>
    prompt.pack.filter((member) => member.id !== view.you.id && member.targets.some((target) => target.id === id)).map(({ name }) => name);
  return prompt.legalTargets.map(({ id, name, seatNo }) => ({
    id,
    description: wantedBy(id).length > 0 ? pick(lang, `${wantedBy(id).join(', ')} chose`, `${wantedBy(id).join(', ')} เลือก`) : undefined,
    label: id === view.you.id ? pick(lang, `${name} (you)`, `${name} (คุณ)`) : fullNameFinder(view.players)(id),
    icon: <SeatContent seatNo={seatNo} avatar={view.players.find((player) => player.id === id)?.avatar} />
  }));
}

/** The Ghost's message to the living. */
export function GhostLetter({ view, lang, sending, submit }: ChoiceProps) {
  const [text, setText] = useState('');
  const letter = text.trim();
  return (
    <>
      <div className="pl-pick-head">
        <span className="pl-pick-label">
          {view.settings.auto
            ? pick(lang, 'Whisper one message to the village', 'กระซิบข้อความหนึ่งครั้งถึงหมู่บ้าน')
            : pick(lang, 'Whisper one message for the moderator', 'กระซิบข้อความหนึ่งครั้งถึงผู้ดำเนินเกม')}
        </span>
        <span className="pl-pick-count tabular">{text.length}/{LETTER_LENGTH}</span>
      </div>
      <textarea
        className="input pl-ghost-text"
        rows={3}
        maxLength={LETTER_LENGTH}
        value={text}
        disabled={sending}
        onChange={(event) => setText(event.target.value)}
        placeholder={pick(lang, 'No names or initials', 'ห้ามใส่ชื่อหรืออักษรย่อ')}
      />
      <div className="pl-actions">
        <button
          type="button"
          className="btn btn-primary btn-lg grow"
          disabled={sending || !letter}
          onClick={() => submit({ text: letter })}
        >
          <Icon name="check" size={18} />
          {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : pick(lang, 'Whisper it', 'กระซิบ')}
        </button>
      </div>
    </>
  );
}

/** The Witch and the Magician may heal tonight's victim, kill someone, or both. */
export function Potions(props: ChoiceProps) {
  const { view, prompt, lang, sending, submit } = props;
  const [healOn, setHealOn] = useState(true);
  const [victim, setVictim] = useState<string | null>(null);
  const attacked = prompt.packTargets[0];
  const attackedName = attacked && fullNameFinder(view.players)(attacked.id);
  const canHeal = prompt.canHeal && attacked !== undefined;
  const heals = canHeal && healOn;
  const targets = targetOptions(props);
  const use = () => {
    if (heals && victim) submit({ choice: 'both', targetId: victim, healTargetId: attacked.id });
    else if (heals) submit({ choice: 'heal', targetId: attacked.id });
    else submit({ choice: 'kill', targetId: victim });
  };
  return (
    <>
      <div className="pl-pick-head">
        <span className="pl-pick-label">
          {attacked
            ? pick(lang, `The pack attacked ${attackedName}.`, `ฝูงหมาป่าโจมตี ${attackedName}`)
            : pick(lang, 'The pack attacked no one tonight.', 'คืนนี้ฝูงหมาป่าไม่ได้โจมตีใคร')}
        </span>
      </div>
      {canHeal && (
        <RadioCards
          multiple
          label={pick(lang, 'Heal potion', 'ยารักษา')}
          options={[
            {
              id: 'heal',
              label: pick(lang, `Heal ${attackedName}`, `รักษา ${attackedName}`),
              description: pick(
                lang,
                `Save ${attackedName} from the pack tonight`,
                `ช่วย ${attackedName} ให้รอดจากฝูงหมาป่าคืนนี้`
              ),
              icon: '+'
            }
          ]}
          value={healOn ? ['heal'] : []}
          disabled={sending}
          onChange={() => setHealOn((on) => !on)}
        />
      )}
      {prompt.canKill && (
        <>
          <div className="pl-pick-head">
            <span className="pl-pick-label">
              {pick(lang, 'Kill potion (optional)', 'ยาพิษ (ไม่บังคับ)')}
            </span>
          </div>
          <RadioCards
            label={pick(lang, 'Kill potion target', 'เป้าหมายยาพิษ')}
            options={targets}
            value={victim ? [victim] : []}
            disabled={sending}
            onChange={(id) => setVictim((before) => (before === id ? null : id))}
          />
        </>
      )}
      {!canHeal && !prompt.canKill && (
        <p className="pl-script">
          {pick(lang, 'You have no potions left this game.', 'คุณใช้ยาไปหมดแล้วในเกมนี้')}
        </p>
      )}
      <div className="pl-actions">
        <button
          type="button"
          className="btn"
          disabled={sending}
          onClick={() => submit({ choice: 'skip' })}
        >
          {pick(lang, 'Do nothing', 'ไม่ทำอะไร')}
        </button>
        {(canHeal || prompt.canKill) && (
          <button
            type="button"
            className="btn btn-primary btn-lg grow"
            disabled={sending || !(heals || victim)}
            onClick={use}
          >
            <Icon name="check" size={18} />
            {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : pick(lang, 'Use potions', 'ใช้ยา')}
          </button>
        )}
      </div>
    </>
  );
}

/** The first night of a group: everyone sees who is on their side. */
export function IdentifyAllies({ view, lang, sending, submit }: ChoiceProps) {
  return (
    <>
      <div className="pl-pick-head">
        <span className="pl-pick-label">
          {pick(lang, 'Open your eyes and take note. You do not choose a target tonight.', 'ลืมตาและจำให้ดี คืนนี้ยังไม่ต้องเลือกเป้าหมาย')}
        </span>
      </div>
      {view.allies.length > 0 ? (
        <div className="pl-targets">
          {view.allies.map((ally) => (
            <div key={ally.id} className="pl-target pl-ally">
              <Seat player={view.players.find((p) => p.id === ally.id)} />
              <span className="pl-target-name"><PlayerName {...ally} /></span>
              <span className="small muted">{roleNameOf(ally, lang)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="pl-script">
          {pick(lang, 'No one else is awake with you tonight.', 'คืนนี้ไม่มีใครตื่นพร้อมคุณ')}
        </p>
      )}
      <div className="pl-actions">
        <button
          type="button"
          className="btn btn-primary btn-lg grow"
          disabled={sending}
          onClick={() => submit({ choice: 'identify' })}
        >
          <Icon name="check" size={18} />
          {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : pick(lang, 'Got it, close my eyes', 'เข้าใจแล้ว หลับตา')}
        </button>
      </div>
    </>
  );
}

/** Everyone else points at one player, or at two. */
export function PickTargets(props: ChoiceProps) {
  const { view, prompt, lang, sending, submit } = props;
  const { pickCount } = prompt;
  // Someone in the pack who changes their mind starts from what they chose before.
  const [selected, setSelected] = useState<string[]>(
    () => prompt.pack.find(({ id }) => id === view.you.id)?.targets.map(({ id }) => id) ?? []
  );
  const [convert, setConvert] = useState(false);
  const targets = targetOptions(props);
  const question =
    pickCount > 1
      ? pick(lang, `Pick ${pickCount} players`, `เลือก ${pickCount} ผู้เล่น`)
      : pick(lang, 'Pick one player', 'เลือกผู้เล่นหนึ่งคน');
  const firstName = selected[0] && fullNameFinder(view.players)(selected[0]);
  const confirmLabel =
    selected.length !== pickCount
      ? pick(lang, 'Confirm choice', 'ยืนยันตัวเลือก')
      : pickCount > 1
        ? pick(lang, `Confirm ${pickCount} players`, `ยืนยัน ${pickCount} ผู้เล่น`)
        : pick(lang, `Confirm ${firstName}`, `ยืนยัน ${firstName}`);
  // One too many replaces the one chosen first.
  const toggle = (id: string) =>
    setSelected((before) => (before.includes(id) ? before.filter((other) => other !== id) : [...before, id].slice(-pickCount)));
  return (
    <>
      <div className="pl-pick-head">
        <span className="pl-pick-label">{question}</span>
        <span className="pl-pick-count tabular">
          {selected.length}/{pickCount}
        </span>
      </div>
      <RadioCards
        multiple={pickCount > 1}
        label={question}
        options={targets}
        value={selected}
        disabled={sending}
        onChange={toggle}
      />
      {prompt.alphaCanConvert && (
        <label className="pl-check-row">
          <input type="checkbox" checked={convert} disabled={sending} onChange={(event) => setConvert(event.target.checked)} />
          <span>{pick(lang, 'Turn the target into a Werewolf instead of killing', 'เปลี่ยนเป้าหมายเป็นมนุษย์หมาป่าแทนการสังหาร')}</span>
        </label>
      )}
      <div className="pl-actions">
        {prompt.optional && (
          <button
            type="button"
            className="btn"
            disabled={sending}
            onClick={() => submit({ choice: 'skip' })}
          >
            {pick(lang, 'Skip', 'ข้าม')}
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary btn-lg grow"
          disabled={sending || selected.length !== pickCount}
          onClick={() =>
            submit({
              targetIds: selected,
              targetId: selected[0] ?? null,
              ...(prompt.alphaCanConvert && convert && { choice: 'convert' })
            })
          }
        >
          <Icon name="check" size={18} />
          {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : confirmLabel}
        </button>
      </div>
    </>
  );
}
