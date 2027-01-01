import { useMemo, useState } from 'react';
import { saveAvatar, type Language, type PlayerView, type SocketAuth } from '../api';
import { StatsButton } from '../components/StatsDialog';
import { avatarUrl, Seat } from '../components/Avatar';
import { AvatarPicker } from '../components/AvatarPicker';
import { ChatPanel, quickReplies } from '../components/Chat';
import { pick } from '../i18n';
import { bySeat } from '../players';
import type { Send } from '../room/useSend';
import { Icon, type IconName } from '../components/ui';
import { TalkRing } from '../voice/speaking';
import { storage } from '../storage';
import { RenameDialog } from './RenameDialog';
import { PlayerName } from '../components/PlayerName';

export function Lobby({ view, lang, auth, send }: { view: PlayerView; lang: Language; auth: SocketAuth; send: Send }) {
  const players = useMemo(() => bySeat(view.players), [view.players]);
  const savedAvatar = view.players.find((p) => p.id === view.you.id)?.avatar;
  // What was just chosen, until the room has it.
  const [picture, setPicture] = useState<string | null>();
  const [renaming, setRenaming] = useState(false);
  const round: Array<{ icon: IconName; title: string; body: string }> = [
    {
      icon: 'moon',
      title: pick(lang, 'Night', 'กลางคืน'),
      body: pick(
        lang,
        'Close your eyes. If your role wakes, choose on this phone.',
        'หลับตาลง หากบทบาทของคุณตื่น ให้เลือกบนมือถือเครื่องนี้'
      )
    },
    {
      icon: 'sun',
      title: pick(lang, 'Day', 'กลางวัน'),
      body: pick(
        lang,
        'Hear who died. Talk, and nominate the player you suspect.',
        'ฟังว่าใครเสียชีวิต พูดคุย และเสนอชื่อผู้เล่นที่คุณสงสัย'
      )
    },
    {
      icon: 'vote',
      title: pick(lang, 'Vote', 'โหวต'),
      body: pick(lang, 'Decide together who has to leave.', 'ตัดสินใจร่วมกันว่าใครต้องออก')
    }
  ];
  return (
    <>
      <section className="pl-card">
        <div className="lobby-you">
          <AvatarPicker
            name={view.you.name}
            picture={picture === undefined ? (savedAvatar ? avatarUrl(savedAvatar) : null) : picture}
            lang={lang}
            onChange={async (next) => {
              // Forget it here first, or the next update would send it again.
              if (!next) storage.setPicture(null);
              await saveAvatar(auth, next);
              storage.setPicture(next);
              setPicture(next);
            }}
          >
            <div className="lobby-name">
              <h2 className="pl-title">
                {pick(lang, "You're in,", 'คุณเข้าห้องแล้ว')} <span className="whole-name"><PlayerName name={view.you.name} username={players.find(({ id }) => id === view.you.id)?.username} /></span>
              </h2>
              <button
                type="button"
                className="btn btn-sm btn-ghost btn-icon"
                aria-haspopup="dialog"
                aria-label={pick(lang, 'Change your name', 'เปลี่ยนชื่อ')}
                title={pick(lang, 'Change your name', 'เปลี่ยนชื่อ')}
                onClick={() => setRenaming(true)}
              >
                <Icon name="pen" size={18} />
              </button>
            </div>
            <p className="muted small">
              {pick(
                lang,
                `Seat ${view.you.seatNo}. The game starts when the moderator deals roles.`,
                `ที่นั่ง ${view.you.seatNo} เกมจะเริ่มเมื่อผู้ดำเนินเกมแจกบทบาท`
              )}
            </p>
          </AvatarPicker>
        </div>
        <div className="village-roster-head">
          <h3>{pick(lang, 'Lobby', 'ห้องรอ')}</h3>
          <span className="muted small tabular" role="status">
            {pick(lang, `${players.length} seated`, `${players.length} คน`)}
          </span>
        </div>
        <ul className="seat-grid">
          {players.map((p) => (
            <li key={p.id} className="seat-tile" data-you={p.id === view.you.id || undefined}>
              <TalkRing id={p.id} />
              <Seat player={p} />
              <span className="seat-tile-copy">
                <span className="seat-tile-name"><PlayerName {...p} /></span>
                {p.id === view.you.id ? (
                  <span className="seat-tile-note seat-tile-you">{pick(lang, 'You', 'คุณ')}</span>
                ) : (
                  !p.connected && <span className="seat-tile-note">{pick(lang, 'Offline', 'ออฟไลน์')}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <StatsButton auth={auth} lang={lang} className="btn btn-block" />
      </section>
      <RenameDialog
        open={renaming}
        name={view.you.name}
        others={players.filter((p) => p.id !== view.you.id).map((p) => p.name)}
        lang={lang}
        send={send}
        onClose={() => setRenaming(false)}
      />
      <ChatPanel chat={view.chat} lang={lang} youId={view.you.id} send={send} quick={quickReplies('lobby', 'player', lang)} />
      <section className="pl-card">
        <h3 className="lobby-round-title">{pick(lang, 'How a round goes', 'หนึ่งรอบเป็นอย่างไร')}</h3>
        <ol className="lobby-round">
          {round.map((step) => (
            <li key={step.icon}>
              <Icon name={step.icon} size={20} />
              <div>
                <strong>{step.title}</strong>
                <p className="muted small">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
