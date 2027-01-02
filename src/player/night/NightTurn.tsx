import { useState } from 'react';
import type { Language, PlayerNightPromptView, PlayerView } from '../../api';
import { SecondsLeft } from '../../components/clock';
import { Icon } from '../../components/ui';
import { pick } from '../../i18n';
import type { Send } from '../../room/useSend';
import { GhostLetter, IdentifyAllies, PickTargets, Potions, type ChoiceProps } from './choices';
import { PackCouncil } from './PackCouncil';

/** One player's turn: what is asked of them, and the choice that answers it. */
export function NightTurn({
  view,
  prompt,
  lang,
  send,
  onCast
}: {
  view: PlayerView;
  prompt: PlayerNightPromptView;
  lang: Language;
  send: Send;
  onCast: (tone: string) => void;
}) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [changing, setChanging] = useState(false);
  const together = prompt.pack.length > 1;
  const submitted = prompt.submitted || sent;
  const submit = async (choice: Record<string, unknown>) => {
    if (sending) return;
    setSending(true);
    setFailed(false);
    const ok = await send('night.action', choice);
    if (ok) onCast(prompt.kind);
    setSent(ok);
    if (ok) setChanging(false);
    setFailed(!ok);
    setSending(false);
  };
  const choice: ChoiceProps = { view, prompt, lang, sending, submit: (answer) => void submit(answer) };

  return (
    <section className="pl-card pl-night-turn" data-skill={prompt.kind} aria-busy={sending}>
      <div className="pl-turn-head">
        <span className="eyebrow">{pick(lang, 'Your turn', 'ตาของคุณ')}</span>
        <h2 className="pl-title">{lang === 'th' ? prompt.labelTh : prompt.labelEn}</h2>
      </div>
      <p className="pl-script">{lang === 'th' ? prompt.scriptTh : prompt.scriptEn}</p>
      {prompt.packBlocked && (
        <p className="pl-banner warn">{pick(lang, 'The pack cannot kill tonight.', 'ฝูงหมาป่าไม่สามารถสังหารเหยื่อในคืนนี้ได้')}</p>
      )}
      {prompt.deadline && !prompt.packAgreed && !(submitted && !together) && (
        <p className="small muted turn-left">
          <Icon name="clock" size={14} />
          <SecondsLeft deadline={prompt.deadline} lang={lang} />
        </p>
      )}
      {failed && (
        <p className="pl-banner warn nw-inline-error" role="alert">
          {pick(lang, 'That choice did not go through. Try again.', 'ส่งตัวเลือกไม่สำเร็จ ลองอีกครั้ง')}
        </p>
      )}
      {together && <PackCouncil {...choice} />}
      {submitted && !changing && together && !prompt.packAgreed ? (
        <ChangeMind lang={lang} onChange={() => setChanging(true)} />
      ) : submitted && !changing ? (
        <div className="pl-submitted" role="status" aria-live="polite">
          <span className="check-badge" aria-hidden="true">
            <Icon name="check" size={30} />
          </span>
          <strong>{pick(lang, 'Choice sent', 'ส่งตัวเลือกแล้ว')}</strong>
          <p className="small muted">
            {view.settings.auto
              ? pick(lang, 'Keep your eyes closed. The night goes on by itself.', 'หลับตาลง กลางคืนจะดำเนินต่อเอง')
              : pick(lang, 'Keep your eyes closed. The moderator will call the next role.', 'หลับตาลง ผู้ดำเนินเกมจะเรียกบทบาทถัดไป')}
          </p>
          {together && <ChangeMind lang={lang} onChange={() => setChanging(true)} />}
        </div>
      ) : prompt.kind === 'ghost' ? (
        <GhostLetter {...choice} />
      ) : prompt.kind === 'witch' || prompt.kind === 'magician' ? (
        <Potions {...choice} />
      ) : prompt.identify ? (
        <IdentifyAllies {...choice} />
      ) : (
        <PickTargets {...choice} />
      )}
    </section>
  );
}

/** The pack can talk it over, so its choice stays open until the moderator goes on. */
function ChangeMind({ lang, onChange }: { lang: Language; onChange: () => void }) {
  return (
    <button type="button" className="btn btn-block" onClick={onChange}>
      <Icon name="undo" size={16} />
      {pick(lang, 'Change my choice', 'เปลี่ยนตัวเลือกของฉัน')}
    </button>
  );
}
