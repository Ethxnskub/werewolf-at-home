import type { ReactNode } from 'react';
import type { Language, ModeratorView } from '../api';
import { Seat } from '../components/Avatar';
import { pick } from '../i18n';
import { ProgressRing } from '../components/ProgressRing';
import { Icon } from '../components/ui';
import { TalkRing } from '../voice/speaking';
import type { Send } from '../room/useSend';
import { NudgeButton } from './NudgeButton';
import { Panel } from './Panel';
import { PlayerName } from '../components/PlayerName';

/** Role cards matter to the host only from the deal until the first night ends. */
export function showsRoleSeen(view: Pick<ModeratorView, 'phase' | 'round'>): boolean {
  return view.phase === 'DEALING' || (view.phase === 'NIGHT' && view.round === 1);
}

export function RoleSeenPanel({
  players,
  lang,
  send,
  children
}: {
  players: Array<Pick<ModeratorView['players'][number], 'id' | 'name' | 'seatNo' | 'ready' | 'connected'>>;
  lang: Language;
  /** Lets the moderator remind whoever has not looked. */
  send?: Send;
  children?: ReactNode;
}) {
  const seen = players.filter((p) => p.ready).length;
  const waiting = players.filter((p) => !p.ready);
  return (
    <Panel title={pick(lang, 'Role cards', 'การ์ดบทบาท')}>
      <div className="seen-summary" role="status">
        <ProgressRing value={seen} total={players.length} label={pick(lang, `${seen}/${players.length} seen`, `ดูแล้ว ${seen}/${players.length}`)} />
        <span>
          <strong>
            {waiting.length === 0
              ? pick(lang, 'Everyone has seen their card', 'ทุกคนดูการ์ดแล้ว')
              : waiting.length === 1
                ? pick(lang, 'One player has not looked yet', 'เหลืออีก 1 คนที่ยังไม่ได้ดู')
                : pick(lang, `${waiting.length} players have not looked yet`, `เหลืออีก ${waiting.length} คนที่ยังไม่ได้ดู`)}
          </strong>
          {waiting.length > 0 && waiting.length <= 4 && <span className="small muted">{waiting.map(({ name }) => name).join(', ')}</span>}
        </span>
      </div>
      <ul className="role-seen-grid">
        {players.map((p) => {
          const status = p.ready ? 'seen' : p.connected ? 'sent' : 'offline';
          return (
            <li key={p.id} className="role-seen-item" data-status={status}>
              <TalkRing id={p.id} />
              <Seat player={p} />
              <span className="role-seen-name"><PlayerName {...p} /></span>
              <span className="role-seen-status">
                <Icon name={status === 'seen' ? 'check' : 'clock'} size={14} />
                {status === 'seen'
                  ? pick(lang, 'Seen', 'ดูแล้ว')
                  : status === 'sent'
                    ? pick(lang, 'Not seen yet', 'ยังไม่ได้ดู')
                    : pick(lang, 'Offline', 'ออฟไลน์')}
              </span>
              {send && status === 'sent' && <NudgeButton player={p} lang={lang} send={send} />}
            </li>
          );
        })}
      </ul>
      {children}
    </Panel>
  );
}
