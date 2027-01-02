import { fullName } from '../../../shared/accounts';
import { roleDefinition } from '../../../shared/roles';
import type { Language, ModeratorPlayerView } from '../../api';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu';
import { Seat } from '../../components/Avatar';
import { pick } from '../../i18n';
import { roleNameOf } from '../../players';
import type { Send } from '../../room/useSend';
import { TalkRing } from '../../voice/speaking';
import { kickNotice } from '../helpers';
import { LastSeen } from '../LastSeen';
import { Panel } from '../Panel';
import { PlayerName } from '../../components/PlayerName';

/** Everyone in the game with their role, and what the moderator can do with them. In an automatic game that is only to remove them. */
export function PlayersPanel({ players, lang, send, auto = false }: { players: ModeratorPlayerView[]; lang: Language; send: Send; auto?: boolean }) {
  const alive = players.filter((player) => player.alive).length;
  return (
    <Panel
      title={pick(lang, 'Players', 'ผู้เล่น')}
      badge={
        <span className="pill">
          {alive}/{players.length} {pick(lang, 'alive', 'มีชีวิต')}
        </span>
      }
    >
      <ul className="list player-list">
        {players.map((player) => (
          <PlayerRow key={player.id} player={player} lang={lang} send={send} auto={auto} />
        ))}
      </ul>
    </Panel>
  );
}

function PlayerRow({ player: p, lang, send, auto }: { player: ModeratorPlayerView; lang: Language; send: Send; auto: boolean }) {
  const role = roleNameOf(p, lang);
  const change: ActionMenuItem = p.alive
    ? {
        key: 'kill',
        label: pick(lang, 'Mark as dead', 'ให้เสียชีวิต'),
        confirmLabel: pick(lang, `Confirm: ${fullName(p)} dies`, `ยืนยัน ${fullName(p)} เสียชีวิต`),
        icon: 'close',
        danger: true,
        onSelect: () => void send('moderator.override', { action: 'kill', playerId: p.id })
      }
    : {
        key: 'revive',
        label: pick(lang, 'Bring back to life', 'ชุบชีวิต'),
        icon: 'shield',
        onSelect: () => void send('moderator.override', { action: 'revive', playerId: p.id })
      };
  const remove: ActionMenuItem = {
    key: 'kick',
    label: pick(lang, 'Remove from the room', 'เตะออกจากห้อง'),
    confirmLabel: kickNotice(lang, true, fullName(p)),
    icon: 'kick',
    danger: true,
    onSelect: () => void send('player.kick', { playerId: p.id })
  };
  return (
    <li className={`list-item one-line ${p.alive ? '' : 'dead'}`}>
      <TalkRing id={p.id} />
      <Seat player={p} />
      <span className={`dot ${p.connected ? 'dot-on' : ''}`} aria-hidden="true" />
      <span className="grow name" title={p.name}>
        <PlayerName {...p} />
        {!p.connected && (
          <span className="small muted block">
            {p.left
              ? pick(lang, 'Left the room', 'ออกจากห้องแล้ว')
              : p.asleep
                ? pick(lang, 'Phone locked', 'จอล็อกอยู่')
                : pick(lang, 'Offline', 'ออฟไลน์')}
            {p.lastSeenAt ? (
              <>
                {' · '}
                <LastSeen at={p.lastSeenAt} lang={lang} />
              </>
            ) : null}
          </span>
        )}
      </span>
      <span className="player-meta">
        <span className="player-tags">
          {!p.alive && <span className="pill">{pick(lang, 'Dead', 'เสียชีวิต')}</span>}
          {p.isBanished && <span className="pill">{pick(lang, 'Banished', 'ถูกเนรเทศ')}</span>}
          {role && (
            <span className={`pill role-pill team-${roleDefinition(p.role ?? '')?.team ?? 'village'}`}>
              {role}
            </span>
          )}
        </span>
        {!p.left && (
          <ActionMenu
            label={pick(lang, `Actions for ${p.name}`, `จัดการ ${p.name}`)}
            items={auto ? [remove] : [change, remove]}
          />
        )}
      </span>
    </li>
  );
}
