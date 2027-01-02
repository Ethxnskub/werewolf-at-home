import { roleDefinition } from '../../../shared/roles';
import type { Language, ModeratorPlayerView } from '../../api';
import { ActionMenu } from '../../components/ActionMenu';
import { Seat } from '../../components/Avatar';
import { pick } from '../../i18n';
import { roleNameOf } from '../../players';
import type { Send } from '../../room/useSend';
import { TalkRing } from '../../voice/speaking';
import { kickNotice } from '../helpers';
import { LastSeen } from '../LastSeen';
import { Panel } from '../Panel';
import { PlayerName } from '../../components/PlayerName';

/** Everyone in the game with their role, and what the moderator can do with them. */
export function PlayersPanel({ players, lang, send }: { players: ModeratorPlayerView[]; lang: Language; send: Send }) {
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
          <PlayerRow key={player.id} player={player} lang={lang} send={send} />
        ))}
      </ul>
    </Panel>
  );
}

function PlayerRow({ player: p, lang, send }: { player: ModeratorPlayerView; lang: Language; send: Send }) {
  const role = roleNameOf(p, lang);
  return (
    <li className={`list-item one-line ${p.alive ? '' : 'dead'}`}>
      <TalkRing id={p.id} />
      <Seat player={p} />
      <span className={`dot ${p.connected ? 'dot-on' : ''}`} aria-hidden="true" />
      <span className="grow name" title={p.name}>
        <PlayerName {...p} />
        {!p.connected && (
          <span className="small muted block">
            {pick(lang, 'Offline', 'ออฟไลน์')}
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
        <ActionMenu
          label={pick(lang, `Actions for ${p.name}`, `จัดการ ${p.name}`)}
          items={[
            p.alive
              ? {
                  key: 'kill',
                  label: pick(lang, 'Mark as dead', 'ให้เสียชีวิต'),
                  confirmLabel: pick(lang, `Confirm: ${p.name} dies`, `ยืนยัน ${p.name} เสียชีวิต`),
                  icon: 'close',
                  danger: true,
                  onSelect: () => void send('moderator.override', { action: 'kill', playerId: p.id })
                }
              : {
                  key: 'revive',
                  label: pick(lang, 'Bring back to life', 'ชุบชีวิต'),
                  icon: 'shield',
                  onSelect: () => void send('moderator.override', { action: 'revive', playerId: p.id })
                },
            {
              key: 'kick',
              label: pick(lang, 'Remove from the room', 'เตะออกจากห้อง'),
              confirmLabel: kickNotice(lang, true, p.name),
              icon: 'kick',
              danger: true,
              onSelect: () => void send('player.kick', { playerId: p.id })
            }
          ]}
        />
      </span>
    </li>
  );
}
