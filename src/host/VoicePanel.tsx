import { useEffect } from 'react';
import type { Language, ModeratorView, SocketAuth } from '../api';
import { pick } from '../i18n';
import { PlayerName } from '../components/PlayerName';
import { Icon } from '../components/ui';
import { VoiceDock } from '../voice/VoiceDock';
import { TalkRing } from '../voice/speaking';
import { useVoice } from '../voice/useVoice';
import type { Send } from '../room/useSend';

/** The moderator turns voice chat on for the room and can mute single players. */
export function VoicePanel({
  auth,
  view,
  lang,
  send
}: {
  auth: SocketAuth;
  view: ModeratorView;
  lang: Language;
  send: Send;
}) {
  const voice = useVoice(auth, view.voice);
  const playing = view.voice?.silence === 'playing';
  const { leave } = voice;
  useEffect(() => {
    if (playing) leave();
  }, [playing, leave]);
  if (!view.voice) return null;
  if (!view.voice.on) {
    return (
      <section className="voice-dock" aria-label={pick(lang, 'Voice chat', 'แชทเสียง')}>
        <div className="voice-row">
          <span className="voice-icon" aria-hidden="true">
            <Icon name="mic-off" size={20} />
          </span>
          <div className="voice-copy">
            <strong>{pick(lang, 'Voice chat is off', 'แชทเสียงปิดอยู่')}</strong>
            <span className="small muted">
              {pick(lang, 'Turn it on if anyone is playing from another place.', 'เปิดใช้หากมีคนเล่นจากที่อื่น')}
            </span>
          </div>
          <div className="voice-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void send('voice.toggle', { on: true })}>
              {pick(lang, 'Turn on', 'เปิด')}
            </button>
          </div>
        </div>
      </section>
    );
  }
  if (playing) {
    return (
      <section className="voice-dock" aria-label={pick(lang, 'Voice chat', 'แชทเสียง')}>
        <div className="voice-row">
          <span className="voice-icon" aria-hidden="true">
            <Icon name="mic" size={20} />
          </span>
          <div className="voice-copy">
            <strong>{pick(lang, 'Voice chat is on', 'แชทเสียงเปิดอยู่')}</strong>
            <span className="small muted">{pick(lang, 'Join it from your player screen.', 'เข้าร่วมได้จากหน้าผู้เล่นของคุณ')}</span>
          </div>
          <div className="voice-actions">
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void send('voice.toggle', { on: false })}>
              {pick(lang, 'Turn off for everyone', 'ปิดสำหรับทุกคน')}
            </button>
          </div>
        </div>
      </section>
    );
  }
  // Names come from the room: someone may have changed theirs since they joined voice chat.
  const players = view.players.filter((player) => voice.people.some((person) => person.id === player.id));
  return (
    <VoiceDock
      voice={voice}
      rules={view.voice}
      lang={lang}
      hostName={pick(lang, 'You', 'คุณ')}
      extra={
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void send('voice.toggle', { on: false })}>
          {pick(lang, 'Turn off for everyone', 'ปิดสำหรับทุกคน')}
        </button>
      }
    >
      {players.length > 0 && (
        <ul className="voice-people">
          {players.map((person) => {
            const isMuted = Boolean(person.voiceMuted);
            return (
              <li key={person.id} className="voice-person">
                <TalkRing id={person.id} />
                <span className="voice-person-name" title={person.name}>
                  <PlayerName {...person} />
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${isMuted ? 'btn-danger' : 'btn-ghost'}`}
                  aria-label={
                    isMuted ? pick(lang, `Unmute ${person.name}`, `เปิดไมค์ ${person.name}`) : pick(lang, `Mute ${person.name}`, `ปิดไมค์ ${person.name}`)
                  }
                  onClick={() => void send('voice.mute', { playerId: person.id, muted: !isMuted })}
                >
                  <Icon name={isMuted ? 'mic-off' : 'mic'} size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </VoiceDock>
  );
}
