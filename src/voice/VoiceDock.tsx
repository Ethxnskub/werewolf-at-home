import type { ReactNode } from 'react';
import type { Language, VoiceSilence, VoiceView } from '../../shared/views';
import { pick } from '../i18n';
import { Icon } from '../components/ui';
import { MicTrouble } from './MicTrouble';
import { TalkRing } from './speaking';
import type { VoiceControls } from './useVoice';

function silenceText(reason: VoiceSilence, lang: Language): string {
  switch (reason) {
    case 'muted':
      return pick(lang, 'The moderator muted you. You can still listen.', 'ผู้ดำเนินเกมปิดไมค์ของคุณ คุณยังฟังได้');
    case 'spectator':
      return pick(lang, 'You are listening. Spectators can talk after the game.', 'คุณกำลังฟังอยู่ ผู้ชมพูดได้หลังจบเกม');
    case 'dead':
      return pick(lang, 'You are out. You can listen until the game ends.', 'คุณออกจากเกมแล้ว คุณฟังได้จนจบเกม');
    case 'silenced':
      return pick(lang, 'You are silenced today. You can still listen.', 'วันนี้คุณถูกปิดปาก คุณยังฟังได้');
    case 'away':
      return pick(lang, 'You were sent away today. You can still listen.', 'วันนี้คุณถูกส่งตัวออกไป คุณยังฟังได้');
    case 'quiet':
    case 'playing':
      return pick(lang, 'Nobody can talk at night.', 'ตอนกลางคืนไม่มีใครพูดได้');
    default:
      return pick(lang, 'Only the moderator can talk at night.', 'ตอนกลางคืนมีเพียงผู้ดำเนินเกมที่พูดได้');
  }
}

function statusText(voice: VoiceControls, silence: VoiceSilence | null, lang: Language): string {
  if (voice.status === 'connecting') return pick(lang, 'Connecting…', 'กำลังเชื่อมต่อ…');
  if (voice.status === 'failed') {
    return pick(lang, 'Voice is not available right now. The game still works.', 'ใช้เสียงไม่ได้ในขณะนี้ แต่ยังเล่นเกมต่อได้');
  }
  if (voice.status === 'idle') {
    return pick(
      lang,
      'Sitting together? Let only one device in that room join, or use headphones.',
      'นั่งอยู่ด้วยกัน? ให้เข้าร่วมเพียงเครื่องเดียวต่อห้อง หรือใช้หูฟัง'
    );
  }
  if (voice.micAsking) return pick(lang, 'Your browser is asking for the microphone. Tap Allow.', 'เบราว์เซอร์กำลังขอใช้ไมโครโฟน แตะ “อนุญาต”');
  if (silence) return silenceText(silence, lang);
  if (voice.micProblem) return pick(lang, 'Nobody can hear you yet. You can already listen.', 'ยังไม่มีใครได้ยินคุณ แต่คุณฟังได้แล้ว');
  if (!voice.micOn) return pick(lang, 'Your microphone is off.', 'ไมโครโฟนของคุณปิดอยู่');
  return voice.heard
    ? pick(lang, 'Everyone can hear you.', 'ทุกคนได้ยินคุณ')
    : pick(lang, 'Turning on your microphone…', 'กำลังเปิดไมโครโฟน…');
}

/** Joining, leaving and muting voice chat. */
export function VoiceDock({
  voice,
  rules,
  lang,
  hostName,
  listed,
  extra,
  children
}: {
  voice: VoiceControls;
  rules: VoiceView | null | undefined;
  lang: Language;
  hostName: string;
  /** Everyone with a tile elsewhere on the screen, which flashes when they talk. The others get one here. */
  listed?: ReadonlyArray<{ id: string }>;
  extra?: ReactNode;
  children?: ReactNode;
}) {
  if (!rules?.on) return null;
  const connected = voice.status === 'connected';
  const unlisted = listed ? voice.people.filter((person) => !listed.some((entry) => entry.id === person.id)) : [];
  return (
    <section className="voice-dock" data-live={voice.heard || undefined} aria-label={pick(lang, 'Voice chat', 'แชทเสียง')}>
      <div className="voice-row">
        <span className="voice-icon" aria-hidden="true">
          <Icon name={connected && !voice.heard ? 'mic-off' : 'mic'} size={20} />
        </span>
        <div className="voice-copy">
          <strong>{pick(lang, 'Voice chat', 'แชทเสียง')}</strong>
          <span className="small muted" role="status">
            {statusText(voice, rules.silence, lang)}
          </span>
        </div>
        <div className="voice-actions" data-connected={connected || undefined}>
          {connected ? (
            <>
              {!rules.silence && !voice.micProblem && (
                <button
                  type="button"
                  className={`btn btn-sm ${voice.micOn ? '' : 'btn-danger'}`}
                  aria-label={voice.micOn ? pick(lang, 'Turn microphone off', 'ปิดไมค์') : pick(lang, 'Turn microphone on', 'เปิดไมค์')}
                  onClick={voice.toggleMic}
                >
                  <Icon name={voice.micOn ? 'mic' : 'mic-off'} size={16} />
                  {voice.micOn ? pick(lang, 'Mic on', 'ไมค์เปิด') : pick(lang, 'Mic off', 'ไมค์ปิด')}
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${voice.soundOn ? '' : 'btn-danger'}`}
                aria-label={voice.soundOn ? pick(lang, 'Turn sound off', 'ปิดเสียง') : pick(lang, 'Turn sound on', 'เปิดเสียง')}
                onClick={voice.toggleSound}
              >
                <Icon name={voice.soundOn ? 'sound' : 'sound-off'} size={16} />
                {voice.soundOn ? pick(lang, 'Sound on', 'เสียงเปิด') : pick(lang, 'Sound off', 'เสียงปิด')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                aria-label={pick(lang, 'Leave voice chat', 'ออกจากแชทเสียง')}
                title={pick(lang, 'Leave voice chat', 'ออกจากแชทเสียง')}
                onClick={voice.leave}
              >
                <Icon name="leave" size={16} />
                {pick(lang, 'Leave', 'ออก')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={voice.status === 'connecting'}
              onClick={() => void voice.join()}
            >
              {pick(lang, 'Join voice', 'เข้าร่วมแชทเสียง')}
            </button>
          )}
          {extra}
        </div>
      </div>
      {connected && voice.micProblem && rules.silence !== 'spectator' && rules.silence !== 'dead' && (
        <MicTrouble problem={voice.micProblem} openMic={voice.openMic} lang={lang} />
      )}
      {connected && unlisted.length > 0 && (
        <ul className="voice-people">
          {unlisted.map((person) => (
            <li key={person.id} className="voice-person">
              <TalkRing id={person.id} />
              <span className="voice-person-name">{person.name || hostName}</span>
            </li>
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}
