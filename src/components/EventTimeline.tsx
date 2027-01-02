import type { Language } from '../api';
import { logEntryText, type LogRoundGroup } from '../gameLog';
import type { LogEntry } from '../../shared/views';
import { Icon, type IconName } from './ui';

type Tone = 'night' | 'day' | 'vote' | 'danger' | 'calm' | 'neutral';

const ICON_BY_TYPE: Record<string, { icon: IconName; tone: Tone }> = {
  'night.begin': { icon: 'moon', tone: 'night' },
  'night.action': { icon: 'moon', tone: 'night' },
  'night.skipped': { icon: 'skip', tone: 'neutral' },
  'attack.blocked': { icon: 'shield', tone: 'calm' },
  'nomination.expired': { icon: 'clock', tone: 'neutral' },
  'night.confirm': { icon: 'moon', tone: 'night' },
  'night.review': { icon: 'moon', tone: 'night' },
  'night.review.edit': { icon: 'moon', tone: 'night' },
  'vampire.kill': { icon: 'moon', tone: 'danger' },
  'day.begin': { icon: 'sun', tone: 'day' },
  'day.second': { icon: 'sun', tone: 'day' },
  'day.endVote': { icon: 'moon', tone: 'vote' },
  'day.endVote.withdrawn': { icon: 'undo', tone: 'neutral' },
  'day.votedToEnd': { icon: 'moon', tone: 'day' },
  'nomination.make': { icon: 'plus', tone: 'vote' },
  'nomination.second': { icon: 'plus', tone: 'vote' },
  'vote.cast': { icon: 'vote', tone: 'vote' },
  'vote.result': { icon: 'vote', tone: 'vote' },
  'vote.eliminated': { icon: 'vote', tone: 'danger' },
  'vote.failed': { icon: 'vote', tone: 'neutral' },
  'player.died': { icon: 'close', tone: 'danger' },
  'moderator.kill': { icon: 'close', tone: 'danger' },
  'hunter.shot': { icon: 'close', tone: 'danger' },
  'bomber.chain': { icon: 'close', tone: 'danger' },
  'lover.chain': { icon: 'close', tone: 'danger' },
  'moderator.kick': { icon: 'kick', tone: 'neutral' },
  'player.left': { icon: 'leave', tone: 'neutral' },
  'player.lost': { icon: 'leave', tone: 'neutral' },
  'moderator.revive': { icon: 'shield', tone: 'calm' },
  'prince.survive': { icon: 'shield', tone: 'calm' },
  'martyr.saved': { icon: 'shield', tone: 'calm' },
  'amulet.destroyed': { icon: 'shield', tone: 'calm' },
  'moderator.role': { icon: 'users', tone: 'neutral' },
  'role.change': { icon: 'users', tone: 'neutral' },
  'game.dealt': { icon: 'users', tone: 'neutral' },
  'hunter.skip': { icon: 'skip', tone: 'neutral' },
  'game.ended': { icon: 'check', tone: 'day' },
  'winner.extra': { icon: 'check', tone: 'day' },
  'history.restore': { icon: 'undo', tone: 'neutral' }
};

function entryIcon(entry: LogEntry): { icon: IconName; tone: Tone } {
  return ICON_BY_TYPE[entry.type] ?? { icon: 'clock', tone: 'neutral' };
}

export function EventTimeline({
  groups,
  lang,
  nameOf,
  groupTitle,
  timeLabel
}: {
  groups: LogRoundGroup[];
  lang: Language;
  nameOf: (id: string) => string;
  groupTitle: (round: number) => string;
  timeLabel: (at: number) => string;
}) {
  return (
    <div className="evt-timeline">
      {groups.map((group) => (
        <section key={group.round} className="evt-group">
          <h4 className="evt-sep">{groupTitle(group.round)}</h4>
          <div className="evt-list-wrap">
            <span className="evt-rail" aria-hidden="true" />
            <ol className="evt-list">
              {group.entries.map((entry) => {
                const text = logEntryText(entry, nameOf, lang);
                const split = text.indexOf(': ');
                const head = split > 0 ? text.slice(0, split) : text;
                const detail = split > 0 ? text.slice(split + 2) : '';
                const { icon, tone } = entryIcon(entry);
                return (
                  <li key={entry.id} className={`evt-row evt-tone-${tone}`}>
                    <span className="evt-node" aria-hidden="true">
                      <Icon name={icon} size={14} />
                    </span>
                    <p className="evt-text">
                      <span className="evt-head">{head}</span>
                      {detail ? <span className="evt-detail"> {detail}</span> : null}
                    </p>
                    <span className="evt-time">{timeLabel(entry.at)}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      ))}
    </div>
  );
}
