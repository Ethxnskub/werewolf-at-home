import type { Language, NightWaitView, PlayerNightResultView, PlayerView } from '../../api';
import { MoonMark } from '../../components/ui';
import { pick } from '../../i18n';
import type { Send } from '../../room/useSend';
import { NightTurn } from './NightTurn';
import { useSkillCast } from './SkillCast';

/** The night, as one player lives it: their turn, what they learned, or the wait for both. */
export function NightPanel({ view, lang, send }: { view: PlayerView; lang: Language; send: Send }) {
  const { layer, castSkill } = useSkillCast();
  const { nightResult: result, nightPrompt: prompt } = view;
  return (
    <>
      {result ? (
        <NightResult result={result} lang={lang} />
      ) : prompt ? (
        // A new turn starts with nothing chosen.
        <NightTurn key={prompt.stepId} view={view} prompt={prompt} lang={lang} send={send} onCast={castSkill} />
      ) : (
        <NightWait wait={view.nightWait} alive={view.you.alive} lang={lang} />
      )}
      {layer}
    </>
  );
}

function NightResult({ result: { round, live, inspected }, lang }: { result: PlayerNightResultView; lang: Language }) {
  return (
    <section
      className="pl-night-result"
      key={`result-${round}-${inspected.length}`}
      aria-live="polite"
    >
      <span className="eyebrow">
        {live ? pick(lang, 'Your night result', 'ผลกลางคืนของคุณ') : pick(lang, 'Night result', 'ผลกลางคืน')}
        {' · '}
        {pick(lang, 'Round', 'รอบ')} {round}
      </span>
      {inspected.map(({ targetId, targetName, resultEn, resultTh, tone }) => (
        <div key={targetId} className="night-result-row">
          <span className="night-result-who">{targetName}</span>
          <span className={`night-verdict ${tone}`}>{pick(lang, resultEn, resultTh)}</span>
        </div>
      ))}
      <p className="night-result-note">
        {live
          ? pick(
              lang,
              'Keep this to yourself. Close your eyes and wait for the moderator.',
              'เก็บผลนี้เป็นความลับ หลับตาลงและรอผู้ดำเนินเกม'
            )
          : pick(lang, 'Keep this to yourself.', 'เก็บผลนี้เป็นความลับ')}
      </p>
    </section>
  );
}

function NightWait({ wait, alive, lang }: { wait: NightWaitView | null; alive: boolean; lang: Language }) {
  return (
    <section
      className={`pl-card pl-night-wait ${alive ? 'pl-night-sleep' : ''}`}
      key={wait?.labelEn}
    >
      {alive && (
        <span className="sleep-moon" aria-hidden="true">
          <MoonMark size={56} />
        </span>
      )}
      {wait ? (
        <>
          <h2 className="pl-title">
            {pick(lang, 'The moderator is with the', 'ผู้ดำเนินเกมกำลังอยู่กับ')}{' '}
            {lang === 'th' ? wait.labelTh : wait.labelEn}
          </h2>
          <p className="pl-wait-line">
            <span className="wait-dot" aria-hidden="true" />
            {alive
              ? pick(lang, 'Stay quiet. You will be called when it is your turn.', 'เงียบไว้ คุณจะถูกเรียกเมื่อถึงตาคุณ')
              : pick(lang, 'Stay quiet, and keep what you know to yourself.', 'เงียบไว้ และเก็บสิ่งที่คุณรู้เป็นความลับ')}
          </p>
          <p className="pl-script">{lang === 'th' ? wait.scriptTh : wait.scriptEn}</p>
        </>
      ) : (
        <p className="pl-script">
          {pick(lang, 'Keep your eyes closed. Wait for the moderator to call you.', 'หลับตาลง รอผู้ดำเนินเกมเรียกคุณ')}
        </p>
      )}
    </section>
  );
}
