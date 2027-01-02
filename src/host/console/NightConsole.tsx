import type { Language, ModeratorNightStepView, ModeratorNightView, ModeratorPlayerView, ModeratorView } from '../../api';
import { Kbd, useShortcut } from '../../components/Kbd';
import { ProgressRing } from '../../components/ProgressRing';
import { StepProgress } from '../../components/StepProgress';
import { Icon, MoonMark } from '../../components/ui';
import { useSecondTap } from '../../hooks';
import { pick } from '../../i18n';
import { fullNameFinder } from '../../players';
import type { Send } from '../../room/useSend';
import { nightActionText } from '../nightText';
import { NudgeButton } from '../NudgeButton';
import { Panel } from '../Panel';

function statusLabel(status: ModeratorNightStepView['status'], lang: Language): string {
  if (status === 'done') return pick(lang, 'Done', 'เสร็จแล้ว');
  return status === 'skipped' ? pick(lang, 'Skipped', 'ข้ามแล้ว') : pick(lang, 'Waiting', 'รออยู่');
}

function NightBadge({ night, phase, lang }: { night: ModeratorNightView; phase: ModeratorView['phase']; lang: Language }) {
  if (night.confirmed) return <span className="pill pill-ok">{pick(lang, 'Confirmed', 'ยืนยันแล้ว')}</span>;
  return (
    <span className="pill">
      {phase === 'DAWN_REVIEW' ? pick(lang, 'Awaiting review', 'รอตรวจสอบ') : pick(lang, 'In progress', 'กำลังดำเนินการ')}
    </span>
  );
}

/** Calls the roles one after another, and keeps the others in sight. */
export function NightConsole({ view, night, lang, send }: { view: ModeratorView; night: ModeratorNightView; lang: Language; send: Send }) {
  const inNight = view.phase === 'NIGHT';
  const current = (inNight && night.steps.find((step) => step.id === night.currentStepId)) || null;
  const chosen = current?.actions.map((action) => action.actorId) ?? [];
  const waiting = current?.actorNames.filter((_, i) => !chosen.includes(current.actorIds[i]!)) ?? [];
  const skip = useSecondTap<string>();
  const next = () => {
    // Moving on while someone is still choosing takes their turn away, so that asks first.
    if (current && waiting.length > 0 && !skip.press(current.id)) return;
    void send('night.next', { stepId: current?.id ?? null });
  };
  useShortcut('N', next, inNight);
  return (
    <Panel
      title={
        <>
          {pick(lang, 'Night', 'กลางคืน')} {view.round}
        </>
      }
      badge={<NightBadge night={night} phase={view.phase} lang={lang} />}
    >
      {current && (
        <CurrentStep
          step={current}
          total={night.steps.length}
          waiting={waiting}
          nameOf={fullNameFinder(view.players)}
          late={current.actorIds.filter((id) => !chosen.includes(id)).flatMap((id) => view.players.find((player) => player.id === id) ?? [])}
          asking={skip.armed === current.id}
          send={send}
          lang={lang}
          onNext={next}
        />
      )}
      <div className="stack">
        {night.steps
          .filter((step) => step !== current)
          .map((step) => (
            <OtherStep key={step.id} step={step} lang={lang} nameOf={fullNameFinder(view.players)} />
          ))}
      </div>
      {inNight && !current && <NightComplete lang={lang} onNext={next} />}
    </Panel>
  );
}

function CurrentStep({
  step,
  total,
  waiting,
  late,
  nameOf,
  asking,
  send,
  lang,
  onNext
}: {
  step: ModeratorNightStepView;
  total: number;
  /** Names of those who have not chosen yet. */
  waiting: string[];
  /** The same people, to be reminded. */
  late: ModeratorPlayerView[];
  nameOf: (id: string) => string;
  /** The next tap goes on without them. */
  asking: boolean;
  send: Send;
  lang: Language;
  onNext: () => void;
}) {
  // All of the pack have chosen, but not the same.
  const torn = step.kind === 'pack' && !step.identify && step.actorCount > 0 && waiting.length === 0 && step.status === 'waiting';
  return (
    <div
      className="night-control"
      role="group"
      aria-label={pick(lang, 'Current night step', 'ขั้นตอนกลางคืนปัจจุบัน')}
    >
      <div className="night-control-info">
        <StepProgress
          current={step.index + 1}
          total={total}
          label={pick(lang, 'Current step', 'ขั้นตอนปัจจุบัน')}
        />
        <div className="night-control-step" key={step.id}>
          <strong className="night-control-title">
            {lang === 'th' ? step.labelTh : step.labelEn}
          </strong>
          <p className="small muted night-control-script">
            {lang === 'th' ? step.scriptTh : step.scriptEn}
          </p>
          <p className="small night-control-status" role="status" aria-live="polite">
            <span>
              {step.actorCount === 0
                ? pick(lang, 'No one wakes for this step. Press Next to continue.', 'ไม่มีผู้เล่นตื่นในขั้นตอนนี้ กดถัดไปเพื่อดำเนินต่อ')
                : torn
                  ? pick(
                      lang,
                      'The pack does not agree yet. Give them a moment, or press Next: most votes count, and in a tie whoever chose first decides.',
                      'ฝูงหมาป่ายังเห็นไม่ตรงกัน รอสักครู่ หรือกดถัดไปเพื่อใช้เสียงส่วนใหญ่ ถ้าเสมอกันจะใช้ของคนที่เลือกก่อน'
                    )
                : waiting.length === 0
                  ? pick(lang, 'Everyone has chosen on their phone. Press Next to continue.', 'ผู้เล่นเลือกครบแล้วบนมือถือ กดถัดไปเพื่อดำเนินต่อ')
                  : `${pick(lang, 'Waiting for', 'รอ')} ${waiting.join(', ')} ${pick(lang, 'to choose on their phone', 'เลือกบนมือถือ')}`}
            </span>
            {step.actorCount > 0 && (
              <ProgressRing
                value={step.submittedCount}
                total={step.actorCount}
                size={40}
                label={pick(lang, `${step.submittedCount} of ${step.actorCount} have chosen`, `เลือกแล้ว ${step.submittedCount} จาก ${step.actorCount}`)}
              />
            )}
          </p>
          {torn && (
            <ul className="small pack-torn">
              {step.actions.map((action) => (
                <li key={action.actorId}>{nightActionText(action, nameOf, lang)}</li>
              ))}
            </ul>
          )}
          {waiting.length > 0 && (
            <p className="small muted">
              {pick(
                lang,
                'Players send their own secret choices from their phones. You just cue the step.',
                'ผู้เล่นส่งตัวเลือกของตัวเองจากมือถือ ผู้ดำเนินเกมเพียงเรียกขั้นตอน'
              )}
            </p>
          )}
          {late.length > 0 && (
            <div className="row">
              {late.map((player) => (
                <NudgeButton key={player.id} player={player} lang={lang} send={send} named />
              ))}
            </div>
          )}
          {asking && (
            <p className="small night-control-skip" role="alert">
              {pick(
                lang,
                'Still waiting for a choice. Tap Skip and continue to move on without it.',
                'ยังรอตัวเลือกอยู่ กดข้ามและทำต่อหากต้องการดำเนินการต่อ'
              )}
            </p>
          )}
        </div>
      </div>
      <div className="night-control-buttons">
        <button
          type="button"
          className="btn btn-primary night-control-next"
          aria-keyshortcuts="N"
          onClick={onNext}
        >
          {asking
            ? pick(lang, 'Skip and continue', 'ข้ามและทำต่อ')
            : step.index === total - 1
              ? pick(lang, 'Finish night and open Dawn', 'จบกลางคืนและเปิดรุ่งอรุณ')
              : pick(lang, 'Next', 'ถัดไป')}
          <Icon name="arrow-right" size={16} className="arrow" />
          <Kbd>N</Kbd>
        </button>
      </div>
    </div>
  );
}

/** A step before or after the open one, with what was chosen in it. */
function OtherStep({ step, lang, nameOf }: { step: ModeratorNightStepView; lang: Language; nameOf: (id: string) => string }) {
  const done = step.status === 'done';
  return (
    <div
      className={`step  ${done ? 'done' : ''}`}
    >
      <span className="step-index" aria-hidden="true">
        {done ? <Icon name="check" size={14} /> : step.index + 1}
      </span>
      <div className="step-body">
        <div className="row between">
          <strong>{lang === 'th' ? step.labelTh : step.labelEn}</strong>
          <span className={`pill ${done ? 'pill-ok' : ''}`}>{statusLabel(step.status, lang)}</span>
        </div>
        <div className="small">
          {step.actorNames.length > 0
            ? `${pick(lang, 'Actors', 'ผู้ทำแอ็กชัน')}: ${step.actorNames.join(', ')}`
            : pick(lang, 'No actors wake', 'ไม่มีผู้เล่นตื่น')}
          {step.actorCount
            ? ` · ${step.submittedCount}/${step.actorCount} ${pick(lang, 'submitted', 'ส่งแล้ว')}`
            : ''}
        </div>
        {step.actions.length > 0 && (
          <ul className="stack" style={{ gap: '4px', marginTop: '4px' }}>
            {step.actions.map((a, i) => (
              <li key={i} className="small">
                {nightActionText(a, nameOf, lang)}
              </li>
            ))}
          </ul>
        )}
        <details className="step-details">
          <summary>{pick(lang, 'Script and targets', 'บทพูดและเป้าหมาย')}</summary>
          <p>{lang === 'th' ? step.scriptTh : step.scriptEn}</p>
          {step.legalTargetNames.length > 0 && (
            <p>
              {pick(lang, 'Targets', 'เป้าหมาย')}: {step.legalTargetNames.join(', ')}
            </p>
          )}
        </details>
      </div>
    </div>
  );
}

function NightComplete({ lang, onNext }: { lang: Language; onNext: () => void }) {
  return (
    <div className="night-next dawn-ready" role="status" aria-live="polite">
      <MoonMark size={22} />
      <div className="grow">
        <strong>{pick(lang, 'Night complete', 'จบกลางคืนแล้ว')}</strong>
        <p className="small muted">
          {pick(lang, 'Every night role has acted. Open the Dawn review to check tonight’s deaths.', 'ทุกบทบาทกลางคืนดำเนินการครบแล้ว เปิดสรุปรุ่งอรุณเพื่อตรวจผู้เสียชีวิตคืนนี้')}
        </p>
      </div>
      <button type="button" className="btn btn-primary" aria-keyshortcuts="N" onClick={onNext}>
        {pick(lang, 'Open Dawn review', 'เปิดสรุปรุ่งอรุณ')}
        <Icon name="arrow-right" size={16} className="arrow" />
        <Kbd>N</Kbd>
      </button>
    </div>
  );
}
