import type { ReactNode } from 'react';
import type { Language, ModeratorView } from '../api';
import { Seat } from '../components/Avatar';
import { pick } from '../i18n';
import { Icon } from '../components/ui';
import { TalkRing } from '../voice/speaking';

/** Role cards matter to the host only from the deal until the first night ends. */
export function showsRoleSeen(view: Pick<ModeratorView, 'phase' | 'round'>): boolean {
  return view.phase === 'DEALING' || (view.phase === 'NIGHT' && view.round === 1);
}

export function RoleSeenPanel({
  players,
  lang,
  children
}: {
  players: Array<Pick<ModeratorView['players'][number], 'id' | 'name' | 'seatNo' | 'ready' | 'connected'>>;
  lang: Language;
  children?: ReactNode;
}) {
  const seen = players.filter((p) => p.ready).length;
  const allSeen = seen === players.length;
  return (
    <section className="panel role-seen">
      <div className="panel-head">
        <h2>{pick(lang, 'Role cards', 'การ์ดบทบาท')}</h2>
        <span className={`pill ${allSeen ? 'pill-ok' : 'pill-accent'}`} role="status" aria-live="polite">
          {pick(lang, `${seen}/${players.length} seen`, `ดูแล้ว ${seen}/${players.length}`)}
        </span>
      </div>
      <ul className="role-seen-grid">
        {players.map((p) => {
          const status = p.ready ? 'seen' : p.connected ? 'sent' : 'offline';
          return (
            <li key={p.id} className="role-seen-item" data-status={status}>
              <TalkRing id={p.id} />
              <Seat player={p} />
              <span className="role-seen-name">{p.name}</span>
              <span className="role-seen-status">
                <Icon name={status === 'seen' ? 'check' : 'clock'} size={14} />
                {status === 'seen'
                  ? pick(lang, 'Seen', 'ดูแล้ว')
                  : status === 'sent'
                    ? pick(lang, 'Not seen yet', 'ยังไม่ได้ดู')
                    : pick(lang, 'Offline', 'ออฟไลน์')}
              </span>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
